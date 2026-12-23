"""Fictional in-memory source rows; no private archive is opened."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'deploy/scripts'))
from extract_argos import extract, format_rut, prepare_local_directories
from argos_archive import decode, read_document
from review_argos_prerequisites import compare
from review_argos_options import observed_attempt, attach_source_names, assigned_slots
import io


class ImportTests(unittest.TestCase):
    def test_private_directories_are_created_without_overwriting_inputs(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            prepare_local_directories(root)
            original = root / '.local/academic/argos/original'
            extracted = root / '.local/academic/argos/extracted'
            self.assertTrue(original.is_dir())
            self.assertTrue(extracted.is_dir())
            self.assertEqual(list(extracted.iterdir()), [])
            source = extracted / 'fictional.archive'
            source.write_bytes(b'fictional source')
            prepare_local_directories(root)
            self.assertEqual(source.read_bytes(), b'fictional source')

    def test_missing_archive_is_not_created_as_an_empty_file(self):
        with tempfile.TemporaryDirectory() as directory:
            missing = Path(directory) / 'missing.archive'
            with self.assertRaises(FileNotFoundError):
                extract(missing, 'NUTRICION Y DIETETICA', '202610', 1, '2026-11-29')
            self.assertFalse(missing.exists())

    def fixture(self, histories):
        return {
            'careers': [{'_id': 'c', 'code': 'FICT', 'name': 'Nutricion y Dietetica'}],
            'students': [{'_id': '1' * 24, 'career': 'c', 'careerCatalog': '202610', 'rut': '201234565'},
                         {'_id': '9' * 24, 'career': 'c', 'careerCatalog': '201810', 'rut': '211234563'}],
            'users': [{'rut': '201234565', 'name': 'Estudiante Ficticio', 'institutionalEmail': 'ficticio@alumnos.ucn.cl', 'authToken': 'NEVER_COPY'}],
            'curriculums': [{'career': 'c', 'catalog': '202610', 'course': 'FICT-1', 'semester': 1}],
            'courses': [{'code': 'FICT-1', 'name': 'Asignatura Ficticia', 'credits': 5, 'prerequisites': []}],
            'studenthistories': histories,
        }

    def run_extract(self, histories, *, catalog='202610', skip_missing_email=False, change_fixture=None, expected_students=1):
        fixture = self.fixture(histories)
        if change_fixture:
            change_fixture(fixture)
        def documents(_path, names):
            for name in names:
                for row in fixture[name]:
                    yield 'bi_salud', name, row
        def decode(row, keys):
            return {key: value for key, value in row.items() if key in keys}
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'fictional.archive'
            source.write_bytes(b'fictional data only')
            with patch('extract_argos.documents', documents), patch('extract_argos.decode', decode):
                return extract(source, 'NUTRICION Y DIETETICA', catalog, expected_students, '2026-11-29', skip_missing_email)

    def row(self, ident, **changes):
        return dict({'_id': str(ident) * 24, 'student': '201234565', 'course': 'FICT-1', 'period': '202610',
                     'status': 'APROBADO', 'grade': 5.2, 'excluded': False}, **changes)

    def test_scope_exclusions_duplicates_and_private_field_allowlist(self):
        result = self.run_extract([self.row(2), self.row(3), self.row(4, excluded=True), self.row(5, course='OLD')])
        self.assertEqual(result['summary']['dispositions'], {'included': 1, 'duplicate': 1, 'excluded': 1, 'unmapped': 1})
        self.assertEqual(result['summary']['students'], 1)
        self.assertNotIn('authToken', result['students'][0])
        self.assertEqual(result['students'][0]['attempts'][0]['attempt']['grade'], '5,2')

    def test_conflicting_status_is_not_projected(self):
        result = self.run_extract([self.row(2), self.row(3, status='REPROBADO', grade=3.0)])
        self.assertEqual(result['summary']['dispositions'], {'conflict': 2})
        self.assertEqual(result['students'][0]['attempts'], [])

    def test_missing_email_is_skipped_only_explicitly_and_never_invented(self):
        def missing_one(fixture):
            fixture['students'].append({'_id':'8'*24, 'career':'c', 'careerCatalog':'202610', 'rut':'221234561'})
            fixture['users'].append({'rut':'221234561', 'name':'Sin correo ficticio', 'institutionalEmail':''})
        # The declared source count must still match before any student is skipped.
        with self.assertRaises(ValueError):
            self.run_extract([], skip_missing_email=True, change_fixture=missing_one)
        result=self.run_extract([], skip_missing_email=True, change_fixture=missing_one, expected_students=2)
        self.assertEqual(result['summary']['students'],1)
        self.assertEqual(result['summary']['skippedMissingEmail'],1)
        self.assertEqual(len(result['students']),1)
        def missing_only(fixture):
            fixture['users'][0]['institutionalEmail']=''
        with self.assertRaises(ValueError):
            self.run_extract([], change_fixture=missing_only)
        with self.assertRaises(ValueError):
            self.run_extract([], skip_missing_email=True, change_fixture=missing_only)

    def test_legacy_catalog_and_out_of_scale_grade_are_kept_separate(self):
        def legacy(fixture):
            fixture['students'][0]['careerCatalog']='201810'
            fixture['students']=fixture['students'][:1]
            fixture['curriculums'][0]['catalog']='201810'
        result=self.run_extract([self.row(2, grade=10)], catalog='201810', change_fixture=legacy)
        self.assertEqual(result['plan']['version'], 'argos-201810')
        self.assertEqual(result['summary']['dispositions'], {'conflict':1})
        self.assertEqual(result['students'][0]['records'][0]['grade'], '10')
        self.assertEqual(result['students'][0]['attempts'], [])
        self.assertTrue(all(c['prerequisites']['kind']=='pending' for c in result['plan']['courses']))

    def test_elective_evidence_does_not_admit_incompatible_grades(self):
        row={'period':'202610','nrc':'10001','status':'APROBADO','grade':10}
        self.assertIsNone(observed_attempt(row,'FICT-OPTION'))
        row['grade']=5.2
        self.assertIsNotNone(observed_attempt(row,'FICT-OPTION'))

    def test_out_of_scale_grade_does_not_silently_select_another_attempt_in_same_period(self):
        result=self.run_extract([self.row(2,grade=10),self.row(3)])
        self.assertEqual(result['summary']['dispositions'],{'conflict':2})
        self.assertEqual(result['students'][0]['attempts'],[])

    def test_bad_identity_and_bson_fail_closed(self):
        with self.assertRaises(ValueError):
            format_rut('201234564')
        with self.assertRaises(ValueError):
            read_document(io.BytesIO(b'\x10\x00\x00\x00bad'))
        with self.assertRaises(ValueError):
            decode(b'\x06\x00\x00\x00\x42\x00')


class PrerequisiteReviewTests(unittest.TestCase):
    def sources(self):
        base = {'SRC-A': {'semester': 1}, 'SRC-B': {'semester': 2}}
        courses = {
            code: {'code': code, 'name': name, 'credits': 5, 'prerequisites': refs,
                   'requirements': [], 'levelPrerequisites': [], 'requiresElectiveLine': False}
            for code, name, refs in [('SRC-A', 'Asignatura A', []), ('SRC-B', 'Asignatura B', ['SRC-A'])]
        }
        reference = {'courses': [
            {'code': 'LOCAL-A', 'name': 'Asignatura A', 'semester': 1, 'credits': 5, 'prerequisites': {'kind': 'pending'}},
            {'code': 'LOCAL-B', 'name': 'Asignatura B', 'semester': 2, 'credits': 5, 'prerequisites': {'kind': 'course', 'code': 'LOCAL-A'}}],
            'prerequisiteEdges': [{'fromCode': 'LOCAL-A', 'toCode': 'LOCAL-B'}]}
        return base, courses, reference

    def test_elective_name_comes_from_its_exact_source_code(self):
        matches=[{'sourceCourse':'OPTION-A','optionCourse':'BLOCK'}, {'sourceCourse':'UNKNOWN','optionCourse':'OTHER'}]
        attach_source_names(matches,[{'code':'OPTION-A','name':'Curso electivo elegido'}, {'code':'BLOCK','name':'Formación general I'}])
        self.assertEqual(matches[0]['sourceName'],'Curso electivo elegido')
        self.assertNotIn('sourceName',matches[1])
        with self.assertRaises(ValueError):
            attach_source_names([{'sourceCourse':'OPTION-A'}],[{'code':'OPTION-A','name':'Uno'},{'code':'OPTION-A','name':'Otro'}])

    def test_single_option_block_needs_unambiguous_curricular_and_observed_codes(self):
        self.assertEqual(assigned_slots('ENGLISH','ENGLISH',{'GLOBAL-1':{'ENGLISH'}}),{'GLOBAL-1'})
        self.assertEqual(assigned_slots('ENGLISH','ENGLISH',{'GLOBAL-1':{'ENGLISH'},'GLOBAL-2':{'ENGLISH'}}),set())
        self.assertEqual(assigned_slots('OPTION','OPTION',{'ELECTIVE':{'OPTION','OTHER'}}),set())
        self.assertEqual(assigned_slots('ELECTIVE','OPTION',{'ELECTIVE':{'OPTION','OTHER'}}),{'ELECTIVE'})
        self.assertEqual(assigned_slots('UNKNOWN','ENGLISH',{'GLOBAL-1':{'ENGLISH'}}),set())

    def test_only_matching_rules_are_confirmed(self):
        result = compare(*self.sources(), {})
        self.assertEqual([row['status'] for row in result], ['matched', 'matched'])
        self.assertEqual(result[0]['rule'], {'kind': 'none'})
        self.assertEqual(result[1]['rule'], {'kind': 'course', 'code': 'SRC-A'})

    def test_external_codes_and_additional_conditions_remain_pending(self):
        base, courses, reference = self.sources()
        courses['SRC-B']['prerequisites'].append('EXTERNAL')
        courses['SRC-A']['requirements'] = ['EXTRA-CONDITION']
        result = compare(base, courses, reference, {})
        self.assertEqual([row['status'] for row in result], ['different', 'different'])
        self.assertTrue(all('rule' not in row for row in result))

    def test_matching_arrows_do_not_invent_an_operator(self):
        base, courses, reference = self.sources()
        reference['courses'][1]['prerequisites'] = {'kind': 'pending'}
        with self.assertRaises(ValueError):
            compare(base, courses, reference, {})


if __name__ == '__main__':
    unittest.main()
