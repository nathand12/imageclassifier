package com.example.imageclassifier.support;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import javax.imageio.ImageIO;

/** Makes small pictures in memory, so no image files are needed in the repository. */
public final class TestImages {

    private TestImages() {}

    public static byte[] jpeg(int width, int height) {
        return encode(width, height, "jpg");
    }

    public static byte[] png(int width, int height) {
        return encode(width, height, "png");
    }

    /** A JPEG that carries EXIF metadata: orientation, camera make and model, and taken-at time. */
    public static byte[] jpegWithExif(int width, int height, int orientation, String make, String model, String takenAt) {
        byte[] plain = jpeg(width, height);
        byte[] exif = exifSegment(orientation, make, model, takenAt);
        ByteBuffer out = ByteBuffer.allocate(plain.length + exif.length);
        out.put(plain, 0, 2);        // FF D8 (start of image)
        out.put(exif);               // our APP1 segment right after it
        out.put(plain, 2, plain.length - 2);
        return out.array();
    }

    private static byte[] encode(int width, int height, String format) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(Color.ORANGE);
        g.fillRect(0, 0, width, height);
        g.setColor(Color.BLUE);
        g.fillRect(0, 0, width / 2, height / 2); // a marker so the picture is not plain
        g.dispose();
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(image, format, out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    // A tiny big-endian TIFF with 4 entries in IFD0, wrapped in an APP1 "Exif" segment.
    private static byte[] exifSegment(int orientation, String make, String model, String takenAt) {
        byte[] makeBytes = ascii(make);
        byte[] modelBytes = ascii(model);
        byte[] dateBytes = ascii(takenAt);
        int ifdStart = 8;
        int dataStart = ifdStart + 2 + 4 * 12 + 4;
        int makeAt = dataStart;
        int modelAt = makeAt + makeBytes.length;
        int dateAt = modelAt + modelBytes.length;
        int tiffLength = dateAt + dateBytes.length;

        ByteBuffer tiff = ByteBuffer.allocate(tiffLength); // big-endian by default
        tiff.put((byte) 'M').put((byte) 'M').putShort((short) 42).putInt(ifdStart);
        tiff.putShort((short) 4);
        entry(tiff, 0x010F, 2, makeBytes.length, makeAt);
        entry(tiff, 0x0110, 2, modelBytes.length, modelAt);
        tiff.putShort((short) 0x0112).putShort((short) 3).putInt(1).putShort((short) orientation).putShort((short) 0);
        entry(tiff, 0x0132, 2, dateBytes.length, dateAt);
        tiff.putInt(0); // no next IFD
        tiff.put(makeBytes).put(modelBytes).put(dateBytes);

        byte[] header = "Exif\0\0".getBytes(StandardCharsets.US_ASCII);
        ByteBuffer segment = ByteBuffer.allocate(2 + 2 + header.length + tiffLength);
        segment.put((byte) 0xFF).put((byte) 0xE1).putShort((short) (2 + header.length + tiffLength));
        segment.put(header).put(tiff.array());
        return segment.array();
    }

    private static void entry(ByteBuffer b, int tag, int type, int count, int offset) {
        b.putShort((short) tag).putShort((short) type).putInt(count).putInt(offset);
    }

    private static byte[] ascii(String text) {
        return (text + "\0").getBytes(StandardCharsets.US_ASCII);
    }
}
