package com.example.imageclassifier.service;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.Image;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;
import org.springframework.stereotype.Component;

/** Makes a JPEG thumbnail (at most 400 px on the long side), turned upright by the EXIF orientation. */
@Component
public class ThumbnailMaker {

    public static final int MAX_SIDE = 400;

    public byte[] make(byte[] original, int orientation) throws IOException {
        BufferedImage source = ImageIO.read(new ByteArrayInputStream(original));
        if (source == null) {
            throw new IOException("Not an image we can decode");
        }
        BufferedImage small = shrink(source, MAX_SIDE);
        BufferedImage upright = turnUpright(small, orientation);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(upright, "jpg", out);
        return out.toByteArray();
    }

    // Shrink first (cheap), then rotate the small picture.
    static BufferedImage shrink(BufferedImage source, int maxSide) {
        int w = source.getWidth();
        int h = source.getHeight();
        double scale = Math.min(1.0, (double) maxSide / Math.max(w, h));
        int newW = Math.max(1, (int) Math.round(w * scale));
        int newH = Math.max(1, (int) Math.round(h * scale));

        BufferedImage result = new BufferedImage(newW, newH, BufferedImage.TYPE_INT_RGB); // JPEG has no alpha
        Graphics2D g = result.createGraphics();
        try {
            g.setColor(Color.WHITE); // PNGs with transparency end up on white
            g.fillRect(0, 0, newW, newH);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            Image scaled = source.getScaledInstance(newW, newH, Image.SCALE_AREA_AVERAGING);
            g.drawImage(scaled, 0, 0, null);
        } finally {
            g.dispose();
        }
        return result;
    }

    /**
     * EXIF orientation values: 1 upright, 2 mirrored, 3 upside down, 4 mirrored vertically,
     * 5 transposed, 6 needs 90 degrees clockwise, 7 transversed, 8 needs 90 degrees counter-clockwise.
     * For each pixel we compute where it lands in the upright picture.
     */
    static BufferedImage turnUpright(BufferedImage in, int orientation) {
        if (orientation == 1) {
            return in;
        }
        int w = in.getWidth();
        int h = in.getHeight();
        boolean quarterTurn = orientation >= 5;
        BufferedImage out = new BufferedImage(quarterTurn ? h : w, quarterTurn ? w : h, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int nx;
                int ny;
                switch (orientation) {
                    case 2 -> { nx = w - 1 - x; ny = y; }
                    case 3 -> { nx = w - 1 - x; ny = h - 1 - y; }
                    case 4 -> { nx = x; ny = h - 1 - y; }
                    case 5 -> { nx = y; ny = x; }
                    case 6 -> { nx = h - 1 - y; ny = x; }
                    case 7 -> { nx = h - 1 - y; ny = w - 1 - x; }
                    default -> { nx = y; ny = w - 1 - x; } // 8
                }
                out.setRGB(nx, ny, in.getRGB(x, y));
            }
        }
        return out;
    }
}
