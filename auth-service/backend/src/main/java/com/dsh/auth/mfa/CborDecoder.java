package com.dsh.auth.mfa;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Minimal CBOR decoder covering the definite-length items used by WebAuthn attestation objects
 * and COSE keys. Maps become {@link LinkedHashMap}, arrays {@link ArrayList}, byte strings
 * {@code byte[]}, integers {@link Long}, and text strings {@link String}.
 */
final class CborDecoder {

  private final byte[] data;
  private int offset;

  private CborDecoder(byte[] data, int offset) {
    this.data = data;
    this.offset = offset;
  }

  /**
   * Decodes one item starting at {@code offset}.
   *
   * @param data CBOR bytes
   * @param offset start offset
   * @return decoded item
   */
  static Object decode(byte[] data, int offset) {
    return new CborDecoder(data, offset).read();
  }

  private Object read() {
    if (offset >= data.length) {
      throw new MfaVerificationException("CBOR 数据不完整");
    }
    int initial = data[offset++] & 0xff;
    int major = initial >> 5;
    int additional = initial & 0x1f;
    if (major == 7) {
      return simple(additional);
    }
    long argument = argument(additional);
    return switch (major) {
      case 0 -> argument;
      case 1 -> -1L - argument;
      case 2 -> bytes(argument);
      case 3 -> new String(bytes(argument), StandardCharsets.UTF_8);
      case 4 -> array(argument);
      case 5 -> map(argument);
      case 6 -> read();
      default -> throw new MfaVerificationException("不支持的 CBOR 类型");
    };
  }

  private Object simple(int additional) {
    return switch (additional) {
      case 20 -> Boolean.FALSE;
      case 21 -> Boolean.TRUE;
      case 22, 23 -> null;
      default -> throw new MfaVerificationException("不支持的 CBOR 简单值");
    };
  }

  private long argument(int additional) {
    if (additional < 24) {
      return additional;
    }
    if (additional == 24) {
      require(1);
      return data[offset++] & 0xffL;
    }
    if (additional == 25) {
      require(2);
      long value = ((data[offset] & 0xffL) << 8) | (data[offset + 1] & 0xffL);
      offset += 2;
      return value;
    }
    if (additional == 26) {
      require(4);
      long value =
          ((data[offset] & 0xffL) << 24)
              | ((data[offset + 1] & 0xffL) << 16)
              | ((data[offset + 2] & 0xffL) << 8)
              | (data[offset + 3] & 0xffL);
      offset += 4;
      return value;
    }
    if (additional == 27) {
      require(8);
      long value = 0;
      for (int index = 0; index < 8; index++) {
        value = (value << 8) | (data[offset + index] & 0xffL);
      }
      offset += 8;
      return value;
    }
    throw new MfaVerificationException("不支持的 CBOR 长度编码");
  }

  private byte[] bytes(long length) {
    int size = boundedLength(length);
    require(size);
    byte[] value = new byte[size];
    System.arraycopy(data, offset, value, 0, size);
    offset += size;
    return value;
  }

  private List<Object> array(long length) {
    int size = boundedLength(length);
    List<Object> values = new ArrayList<>(size);
    for (int index = 0; index < size; index++) {
      values.add(read());
    }
    return values;
  }

  private Map<Object, Object> map(long length) {
    int size = boundedLength(length);
    Map<Object, Object> values = new LinkedHashMap<>(size);
    for (int index = 0; index < size; index++) {
      Object key = read();
      values.put(key, read());
    }
    return values;
  }

  private int boundedLength(long length) {
    if (length < 0 || length > data.length - offset || length > 1_000_000) {
      throw new MfaVerificationException("CBOR 长度无效");
    }
    return (int) length;
  }

  private void require(int size) {
    if (offset + size > data.length) {
      throw new MfaVerificationException("CBOR 数据不完整");
    }
  }

  /** Writes CBOR byte-string header and payload; used by tests and internal helpers. */
  static byte[] encodeByteString(byte[] value) {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    writeHeader(out, 2, value.length);
    out.writeBytes(value);
    return out.toByteArray();
  }

  private static void writeHeader(ByteArrayOutputStream out, int major, int length) {
    int prefix = major << 5;
    if (length < 24) {
      out.write(prefix | length);
    } else if (length < 256) {
      out.write(prefix | 24);
      out.write(length);
    } else {
      out.write(prefix | 25);
      out.write((length >> 8) & 0xff);
      out.write(length & 0xff);
    }
  }
}
