package com.fooddelivery.restaurant.controller;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import com.fooddelivery.restaurant.model.MenuItem;
import com.fooddelivery.restaurant.repository.MenuItemRepository;
import com.fooddelivery.restaurant.repository.RestaurantRepository;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;

@RestController
@RequestMapping("/restaurants")
@SecurityRequirement(name = "bearerAuth")
public class MenuItemController {

    private static final BigDecimal MAX_PRICE = new BigDecimal("100000");

    private final MenuItemRepository menuItemRepository;
    private final RestaurantRepository restaurantRepository;

    public MenuItemController(MenuItemRepository menuItemRepository,
                              RestaurantRepository restaurantRepository) {
        this.menuItemRepository = menuItemRepository;
        this.restaurantRepository = restaurantRepository;
    }

    @GetMapping("/{restaurantId}/menu")
    public List<MenuItem> getMenu(@PathVariable Long restaurantId) {
        return menuItemRepository.findByRestaurantId(restaurantId);
    }

    @PostMapping("/{restaurantId}/menu")
    public MenuItem addMenuItem(
            @PathVariable Long restaurantId,
            @RequestBody MenuItem menuItem) {

        requireRestaurant(restaurantId);
        validate(menuItem);
        menuItem.setRestaurantId(restaurantId);
        if (menuItem.getAvailable() == null) {
            menuItem.setAvailable(true);
        }
        return menuItemRepository.save(menuItem);
    }

    /** Full update of a dish (name, description, price, availability, photo). */
    @PutMapping("/{restaurantId}/menu/{menuItemId}")
    public MenuItem updateMenuItem(
            @PathVariable Long restaurantId,
            @PathVariable Long menuItemId,
            @RequestBody MenuItem update) {

        MenuItem existing = requireItem(restaurantId, menuItemId);
        validate(update);
        existing.setName(update.getName());
        existing.setDescription(update.getDescription());
        existing.setPrice(update.getPrice());
        if (update.getAvailable() != null) {
            existing.setAvailable(update.getAvailable());
        }
        // Only replace the photo when the caller sends one; an empty string clears it.
        if (update.getImageUrl() != null) {
            existing.setImageUrl(update.getImageUrl().isBlank() ? null : update.getImageUrl());
        }
        return menuItemRepository.save(existing);
    }

    /** Restaurants flip an item in or out of stock: body {"available": true|false}. */
    @PatchMapping("/{restaurantId}/menu/{menuItemId}/availability")
    public MenuItem setAvailability(
            @PathVariable Long restaurantId,
            @PathVariable Long menuItemId,
            @RequestBody Map<String, Boolean> body) {

        Boolean available = body.get("available");
        if (available == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Body must be {\"available\": true|false}");
        }
        MenuItem existing = requireItem(restaurantId, menuItemId);
        existing.setAvailable(available);
        return menuItemRepository.save(existing);
    }

    @DeleteMapping("/{restaurantId}/menu/{menuItemId}")
    public ResponseEntity<Void> deleteMenuItem(
            @PathVariable Long restaurantId,
            @PathVariable Long menuItemId) {

        menuItemRepository.delete(requireItem(restaurantId, menuItemId));
        return ResponseEntity.noContent().build();
    }

    // ---- helpers -------------------------------------------------------------------------

    private void requireRestaurant(Long restaurantId) {
        if (!restaurantRepository.existsById(restaurantId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Restaurant " + restaurantId + " not found");
        }
    }

    private MenuItem requireItem(Long restaurantId, Long menuItemId) {
        return menuItemRepository.findById(menuItemId)
                .filter(m -> m.getRestaurantId().equals(restaurantId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Menu item " + menuItemId + " not found in restaurant " + restaurantId));
    }

    private void validate(MenuItem m) {
        if (m.getName() == null || m.getName().isBlank() || m.getName().length() > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "name is required (max 100 characters)");
        }
        if (m.getDescription() != null && m.getDescription().length() > 255) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "description is too long (max 255 characters)");
        }
        if (m.getPrice() == null || m.getPrice().signum() <= 0 || m.getPrice().compareTo(MAX_PRICE) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "price must be greater than 0 and at most 100000");
        }
        if (m.getImageUrl() != null && m.getImageUrl().length() > 500) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "imageUrl is too long");
        }
    }
}
