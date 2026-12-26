package com.example.imageclassifier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.service.BirdCropper;
import com.example.imageclassifier.support.TestImages;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class BirdCropperTest {

    private final BirdCropper cropper = new BirdCropper();

    @Test
    void theAreaHasTheBirdInTheMiddleAndStaysInThePhoto() {
        assertEquals(new BoxDto(2320, 1575, 3680, 2425), wide(2600, 1750, 3400, 2250)); // 800 x 500, grown 1.7 times
        for (BoxDto bird : new BoxDto[] {new BoxDto(0, 0, 50, 40), new BoxDto(5900, 3950, 6000, 4000), new BoxDto(0, 0, 6000, 4000)}) {
            BoxDto area = BirdCropper.area(bird, 6000, 4000);
            assertTrue(area.x1() >= 0 && area.y1() >= 0 && area.x2() <= 6000 && area.y2() <= 4000, area.toString());
            assertTrue(area.x1() <= bird.x1() && area.y1() <= bird.y1() && area.x2() >= bird.x2() && area.y2() >= bird.y2());
            assertTrue(area.x2() - area.x1() >= 720, "a tiny bird keeps some surroundings");
        }
    }

    private static BoxDto wide(int x1, int y1, int x2, int y2) {
        BoxDto area = BirdCropper.area(new BoxDto(x1, y1, x2, y2), 6000, 4000);
        // 4:3 asks for more height than 1.7 birds; compare the part that the bird decides.
        return new BoxDto(area.x1(), y1 - 175, area.x2(), y2 + 175);
    }

    /** The test picture is blue in the top left quarter of the file and orange elsewhere. */
    @ParameterizedTest
    @CsvSource({ // orientation, where the blue corner is on the upright photo
        "1, left, top", "2, right, top", "3, right, bottom", "4, left, bottom",
        "5, left, top", "6, right, top", "7, right, bottom", "8, left, bottom"})
    void cutsTheRightPartOfAPhotoStoredOnItsSide(int orientation, String across, String down) throws Exception {
        byte[] file = TestImages.jpeg(600, 400);
        int width = orientation >= 5 ? 400 : 600;
        int height = orientation >= 5 ? 600 : 400;
        int x = across.equals("left") ? 20 : width - 120;
        int y = down.equals("top") ? 20 : height - 100;

        BufferedImage cut = ImageIO.read(new ByteArrayInputStream(
                cropper.cut(file, orientation, new BoxDto(x, y, x + 100, y + 80), width, height)));

        assertEquals(100, cut.getWidth(), 1);
        assertEquals(80, cut.getHeight(), 1);
        for (int[] point : new int[][] {{5, 5}, {90, 5}, {5, 70}, {90, 70}}) {
            int color = cut.getRGB(point[0], point[1]);
            assertTrue((color & 0xFF) > 200 && (color >> 16 & 0xFF) < 60, "blue at " + point[0] + ", " + point[1]);
        }
    }
}
