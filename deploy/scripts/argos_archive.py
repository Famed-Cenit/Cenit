"""Read a mongodump archive without restoring MongoDB or executing its metadata.

The caller selects collections and fields. Never log returned document values.
"""
import struct
from pathlib import Path

END = object()
MAX_DOCUMENT = 16 * 1024 * 1024


def read_document(stream, keep=True):
    head = stream.read(4)
    if not head:
        return END
    if head == b'\xff' * 4:
        return None
    if len(head) != 4:
        raise ValueError('Archivo truncado')
    size = struct.unpack('<I', head)[0]
    if not 5 <= size <= MAX_DOCUMENT:
        raise ValueError('Longitud BSON no admitida')
    if not keep:
        stream.seek(size - 4, 1)
        return True
    data = head + stream.read(size - 4)
    if len(data) != size or data[-1] != 0:
        raise ValueError('Documento BSON incompleto')
    return data


def decode(data, keys=None, depth=0, types_only=False):
    if depth > 100:
        raise ValueError('Documento demasiado profundo')
    offset, result = 4, {}
    while offset < len(data) - 1:
        kind = data[offset]
        offset += 1
        end = data.index(0, offset)
        key = data[offset:end].decode('utf-8')
        offset = end + 1
        selected = keys is None or key in keys
        keep, value = selected and not types_only, None
        if kind in (2, 13, 14):
            size = struct.unpack_from('<i', data, offset)[0]
            offset += 4
            if size < 1 or offset + size > len(data) or data[offset + size - 1] != 0:
                raise ValueError('Cadena BSON inválida')
            if keep:
                value = data[offset:offset + size - 1].decode('utf-8')
            offset += size
        elif kind in (3, 4):
            size = struct.unpack_from('<i', data, offset)[0]
            if size < 5 or offset + size > len(data):
                raise ValueError('Objeto BSON inválido')
            if keep:
                value = decode(data[offset:offset + size], depth=depth + 1)
                if kind == 4:
                    if list(value) != [str(i) for i in range(len(value))]:
                        raise ValueError('Array BSON inválido')
                    value = list(value.values())
            offset += size
        elif kind == 7:
            if keep:
                value = data[offset:offset + 12].hex()
            offset += 12
        elif kind in (1, 9, 16, 17, 18):
            fmt, size = ('<i', 4) if kind == 16 else ('<d', 8) if kind == 1 else ('<q', 8)
            if keep:
                value = struct.unpack_from(fmt, data, offset)[0]
            offset += size
        elif kind == 8:
            if data[offset] not in (0, 1):
                raise ValueError('Booleano BSON inválido')
            if keep:
                value = bool(data[offset])
            offset += 1
        elif kind == 5:
            size = struct.unpack_from('<i', data, offset)[0]
            if size < 0:
                raise ValueError('Binario BSON inválido')
            offset += 5 + size
        elif kind in (6, 10, 127, 255):
            pass
        elif kind == 11:
            offset = data.index(0, offset) + 1
            offset = data.index(0, offset) + 1
        elif kind == 19:
            offset += 16
        elif kind == 15:
            size = struct.unpack_from('<i', data, offset)[0]
            if size < 14:
                raise ValueError('Código BSON inválido')
            offset += size  # Skip only; never execute BSON code.
        elif kind == 12:
            size = struct.unpack_from('<i', data, offset)[0]
            if size < 1:
                raise ValueError('Referencia BSON inválida')
            offset += 4 + size + 12
        else:
            raise ValueError('Tipo BSON no admitido')
        if offset > len(data) - 1 or key in result:
            raise ValueError('Estructura BSON inválida')
        if selected:
            result[key] = kind if types_only else value
    if offset != len(data) - 1:
        raise ValueError('Final BSON inválido')
    return result


def documents(path, collections):
    with Path(path).open('rb') as stream:
        if stream.read(4) != b'\x6d\xe2\x99\x81':
            raise ValueError('Se requiere un archive de mongodump descomprimido')
        if read_document(stream) in (END, None):
            raise ValueError('Falta cabecera del archive')
        while True:
            meta = read_document(stream, False)
            if meta is None:
                break
            if meta is END:
                raise ValueError('Preámbulo truncado')
        while True:
            header = read_document(stream)
            if header is END:
                return
            if header is None:
                raise ValueError('Bloque sin cabecera')
            namespace = decode(header, {'db', 'collection'})
            collection = namespace.get('collection')
            while True:
                body = read_document(stream, collection in collections)
                if body is None:
                    break
                if body is END:
                    raise ValueError('Bloque truncado')
                if collection in collections:
                    yield namespace['db'], collection, body
