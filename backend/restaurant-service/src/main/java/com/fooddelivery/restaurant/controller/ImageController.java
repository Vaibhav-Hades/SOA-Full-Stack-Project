package com.fooddelivery.restaurant.controller;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;

/**
 * Stores restaurant / dish photos on disk and serves them back.
 *
 *  POST /restaurants/images        multipart field "file"  ->  {"imageUrl": "/api/restaurants/images/<name>"}
 *  GET  /restaurants/images/{name}                          ->  the image bytes
 *
 * The file type is decided from the file's own signature (JPEG / PNG / WebP), never from the client-supplied
 * name or content type. Stored names are random UUIDs and only names of that exact shape can be requested,
 * so no request can reach any other file on disk.
 */
@RestController
@RequestMapping("/restaurants/images")
@SecurityRequirement(name = "bearerAuth")
public class ImageController {

    private static final Pattern STORED_NAME = Pattern.compile("^[0-9a-f]{32}\\.(jpg|png|webp)$");

    private final Path uploadDir;

    public ImageController(@Value("${app.upload-dir:uploads}") String dir) throws IOException {
        this.uploadDir = Path.of(dir).toAbsolutePath().normalize();
        Files.createDirectories(uploadDir);
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, String>> upload(@RequestParam("file") MultipartFile file) throws IOException {
        if (file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "No file uploaded");
        }
        byte[] bytes = file.getBytes();
        String ext = detectExtension(bytes);
        if (ext == null) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Only JPEG, PNG or WebP images are accepted");
        }
        String name = UUID.randomUUID().toString().replace("-", "") + "." + ext;
        Files.write(uploadDir.resolve(name), bytes, StandardOpenOption.CREATE_NEW);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("imageUrl", "/api/restaurants/images/" + name));
    }

    @GetMapping("/{name}")
    public ResponseEntity<byte[]> get(@PathVariable String name) throws IOException {
        if (!STORED_NAME.matcher(name).matches()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Image not found");
        }
        Path file = uploadDir.resolve(name).normalize();
        if (!file.startsWith(uploadDir) || !Files.isRegularFile(file)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Image not found");
        }
        String ext = name.substring(name.lastIndexOf('.') + 1);
        MediaType type = switch (ext) {
            case "png" -> MediaType.IMAGE_PNG;
            case "webp" -> MediaType.parseMediaType("image/webp");
            default -> MediaType.IMAGE_JPEG;
        };
        return ResponseEntity.ok()
                .contentType(type)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePrivate().immutable())
                .header("X-Content-Type-Options", "nosniff")
                .body(Files.readAllBytes(file));
    }

    private static String detectExtension(byte[] b) {
        if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
            return "jpg";
        }
        if (b.length >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G'
                && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) {
            return "png";
        }
        if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') {
            return "webp";
        }
        return null;
    }
}
