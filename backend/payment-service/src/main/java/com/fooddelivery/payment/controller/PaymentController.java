package com.fooddelivery.payment.controller;

import com.fooddelivery.payment.model.Payment;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import com.fooddelivery.payment.repository.PaymentRepository;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/payments")
@SecurityRequirement(name = "bearerAuth")
public class PaymentController {

    private final PaymentRepository paymentRepository;

    public PaymentController(PaymentRepository paymentRepository) {
        this.paymentRepository = paymentRepository;
    }

    @PostMapping
    public Payment createPayment(@RequestBody Payment payment) {
        return paymentRepository.save(payment);
    }

    @GetMapping
    public List<Payment> getAllPayments() {
        return paymentRepository.findAll();
    }

    @GetMapping("/{id}")
    public Payment getPaymentById(@PathVariable Long id) {
        return paymentRepository.findById(id).orElse(null);
    }

    @PutMapping("/{id}")
    public Payment updatePayment(
            @PathVariable Long id,
            @RequestBody Payment payment) {

        Payment existing = paymentRepository.findById(id).orElse(null);

        if (existing == null) {
            return null;
        }

        existing.setOrderId(payment.getOrderId());
        existing.setAmount(payment.getAmount());
        existing.setStatus(payment.getStatus());

        return paymentRepository.save(existing);
    }

    @DeleteMapping("/{id}")
    public String deletePayment(@PathVariable Long id) {

        if (!paymentRepository.existsById(id)) {
            return "Payment not found";
        }

        paymentRepository.deleteById(id);
        return "Payment deleted successfully";
    }
}