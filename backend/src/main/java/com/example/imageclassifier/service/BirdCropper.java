package com.example.imageclassifier.service;

import com.example.imageclassifier.dto.BoxDto;
import java.awt.Rectangle;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Iterator;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import org.springframework.stereotype.Component;

/** Cuts one bird out of the original photo, with some of its surroundings, at the photo's own quality. */
@Component
public class BirdCropper {

    static final int MAX_SIDE = 1600; // of a cut, and of the preview of a whole photo
    private static final double SURROUNDINGS = 1.7; // the cut is this much larger than the bird
    private static final double SHAPE = 4.0 / 3;
    private static final double LEAST = 0.12; // of the photo's width: a tiny bird keeps some context
    private static final float QUALITY = 0.9f;

    /** The part of the photo to show for a bird: 4:3 where the photo has room, with the bird in the middle. */
    public static BoxDto area(BoxDto bird, int width, int height) {
        double w = Math.max((bird.x2() - bird.x1()) * SURROUNDINGS, width * LEAST);
        double h = Math.max((bird.y2() - bird.y1()) * SURROUNDINGS, w / SHAPE);
        w = Math.min(width, Math.max(w, h * SHAPE));
        h = Math.min(height, h);
        int x = (int) Math.round(clamp((bird.x1() + bird.x2() - w) / 2, width - w));
        int y = (int) Math.round(clamp((bird.y1() + bird.y2() - h) / 2, height - h));
        return new BoxDto(x, y, Math.min(width, x + (int) Math.round(w)), Math.min(height, y + (int) Math.round(h)));
    }

    private static double clamp(double value, double max) {
        return Math.max(0, Math.min(max, value));
    }

    /**
     * A JPEG of an area. The area counts in pixels of the upright photo, which is width x height;
     * only that part of the file is decoded, so a large photo stays quick.
     */
    public byte[] cut(byte[] original, int orientation, BoxDto area, int width, int height) throws IOException {
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(original))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw new IOException("Not an image we can decode");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                ImageReadParam param = reader.getDefaultReadParam();
                param.setSourceRegion(inFile(area, orientation, width, height, reader.getWidth(0), reader.getHeight(0)));
                BufferedImage part = ThumbnailMaker.shrink(reader.read(0, param), MAX_SIDE);
                return jpeg(ThumbnailMaker.turnUpright(part, orientation));
            } finally {
                reader.dispose();
            }
        }
    }

    /** The whole photo, upright, as a JPEG of at most 1600 px. */
    public byte[] preview(byte[] original, int orientation) throws IOException {
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(original))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw new IOException("Not an image we can decode");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                ImageReadParam param = reader.getDefaultReadParam();
                // Skips pixels, but keeps at least two for each one of the preview.
                int step = Math.max(1, Math.max(reader.getWidth(0), reader.getHeight(0)) / (2 * MAX_SIDE));
                param.setSourceSubsampling(step, step, 0, 0);
                BufferedImage small = ThumbnailMaker.shrink(reader.read(0, param), MAX_SIDE);
                return jpeg(ThumbnailMaker.turnUpright(small, orientation));
            } finally {
                reader.dispose();
            }
        }
    }

    /** Where an area of the upright photo is in the file, which the camera may have stored on its side. */
    static Rectangle inFile(BoxDto area, int orientation, int width, int height, int fileWidth, int fileHeight) {
        double left = (double) area.x1() / width;
        double right = (double) area.x2() / width;
        double top = (double) area.y1() / height;
        double bottom = (double) area.y2() / height;
        double[] part = switch (orientation) { // left, top, right, bottom in the file, 0 to 1
            case 2 -> new double[] {1 - right, top, 1 - left, bottom};
            case 3 -> new double[] {1 - right, 1 - bottom, 1 - left, 1 - top};
            case 4 -> new double[] {left, 1 - bottom, right, 1 - top};
            case 5 -> new double[] {top, left, bottom, right};
            case 6 -> new double[] {top, 1 - right, bottom, 1 - left};
            case 7 -> new double[] {1 - bottom, 1 - right, 1 - top, 1 - left};
            case 8 -> new double[] {1 - bottom, left, 1 - top, right};
            default -> new double[] {left, top, right, bottom};
        };
        int x = (int) (part[0] * fileWidth);
        int y = (int) (part[1] * fileHeight);
        return new Rectangle(x, y, Math.max(1, (int) (part[2] * fileWidth) - x), Math.max(1, (int) (part[3] * fileHeight) - y));
    }

    private static byte[] jpeg(BufferedImage image) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpg").next();
        var bytes = new ByteArrayOutputStream();
        try (var out = new MemoryCacheImageOutputStream(bytes)) {
            writer.setOutput(out);
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(QUALITY);
            writer.write(null, new IIOImage(image, null, null), param);
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
    }
}
