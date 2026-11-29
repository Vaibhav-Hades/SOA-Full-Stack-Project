package com.fooddelivery.restaurant.service;

import com.fooddelivery.restaurant.model.Restaurant;
import com.fooddelivery.restaurant.repository.RestaurantRepository;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;

@Service
public class RestaurantService {

    private final RestaurantRepository restaurantRepository;

    public RestaurantService(RestaurantRepository restaurantRepository) {
        this.restaurantRepository = restaurantRepository;
    }

    public Restaurant createRestaurant(Restaurant restaurant) {
        return restaurantRepository.save(restaurant);
    }

    public List<Restaurant> getAllRestaurants() {
        return restaurantRepository.findAll();
    }

    public Optional<Restaurant> getRestaurantById(Long id) {
        return restaurantRepository.findById(id);
    }

    public Restaurant updateRestaurant(Long id, Restaurant updatedRestaurant) {

        Restaurant existingRestaurant =
                restaurantRepository.findById(id)
                        .orElseThrow(() ->
                                new RuntimeException("Restaurant not found"));

        existingRestaurant.setName(updatedRestaurant.getName());
        existingRestaurant.setLocation(updatedRestaurant.getLocation());
        existingRestaurant.setRating(updatedRestaurant.getRating());
        // Only replace the photo when the caller sends one, so older clients that omit it do not wipe it.
        if (updatedRestaurant.getImageUrl() != null) {
            existingRestaurant.setImageUrl(updatedRestaurant.getImageUrl().isBlank() ? null : updatedRestaurant.getImageUrl());
        }

        return restaurantRepository.save(existingRestaurant);
    }

    public void deleteRestaurant(Long id) {
        restaurantRepository.deleteById(id);
    }
}