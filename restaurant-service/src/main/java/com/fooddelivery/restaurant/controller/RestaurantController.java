package com.fooddelivery.restaurant.controller;

import org.springframework.web.bind.annotation.GetMapping;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.servers.Server;

@RestController
@RequestMapping("/restaurants")
@SecurityRequirement(name = "bearerAuth")
@OpenAPIDefinition(
    info = @Info(
        title = "Restaurant Service API",
        version = "1.0"
    ),
    servers = {
        @Server(url = "http://localhost:8080/api")
    }
)
public class RestaurantController {

    @GetMapping
    public String getRestaurants() {
        return "Restaurant Service is running";
    }
}