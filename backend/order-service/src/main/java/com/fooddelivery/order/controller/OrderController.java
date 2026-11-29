package com.fooddelivery.order.controller;

import org.springframework.beans.factory.annotation.Value;
import com.fooddelivery.order.model.Order;
import com.fooddelivery.order.repository.OrderRepository;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;

import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/orders")
@SecurityRequirement(name = "bearerAuth")
public class OrderController {
	@Value("${server.port}")
	private String serverPort;
    private final OrderRepository orderRepository;

    public OrderController(OrderRepository orderRepository) {
        this.orderRepository = orderRepository;
    }
    @GetMapping("/instance")
    public String getInstance() {
        return "Order Service instance running on port: " + serverPort;
    }

    @PostMapping
    public Order createOrder(@RequestBody Order order) {
        return orderRepository.save(order);
    }

    @GetMapping
    public List<Order> getAllOrders() {
        return orderRepository.findAll();
    }

    @GetMapping("/{id}")
    public Order getOrderById(@PathVariable Long id) {
        return orderRepository.findById(id).orElse(null);
    }

    @PutMapping("/{id}")
    public Order updateOrder(
            @PathVariable Long id,
            @RequestBody Order order) {

        Order existing = orderRepository.findById(id).orElse(null);

        if (existing == null) {
            return null;
        }

        existing.setUserId(order.getUserId());
        existing.setRestaurantId(order.getRestaurantId());
        existing.setTotalAmount(order.getTotalAmount());
        existing.setOrderStatus(order.getOrderStatus());

        return orderRepository.save(existing);
    }
    @GetMapping("/{id}/status")
    public String getOrderStatus(@PathVariable Long id) {

        Order order = orderRepository.findById(id).orElse(null);

        if (order == null) {
            return "Order not found";
        }

        return "Order Status: " + order.getOrderStatus();
    }
    @DeleteMapping("/{id}")
    public String deleteOrder(@PathVariable Long id) {

        if (!orderRepository.existsById(id)) {
            return "Order not found";
        }

        orderRepository.deleteById(id);
        return "Order deleted successfully";
    }
}