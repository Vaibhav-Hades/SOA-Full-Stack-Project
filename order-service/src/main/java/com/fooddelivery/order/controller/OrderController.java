package com.fooddelivery.order.controller;

import org.springframework.web.bind.annotation.GetMapping;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.servers.Server;

@RestController
@RequestMapping("/orders")
@SecurityRequirement(name = "bearerAuth")
@OpenAPIDefinition(
    info = @Info(
        title = "Order Service API",
        version = "1.0"
    ),
    servers = {
        @Server(url = "http://localhost:8080/api")
    }
)
public class OrderController {

    @GetMapping
    public String getOrders() {
        return "Order Service is running";
    }
}