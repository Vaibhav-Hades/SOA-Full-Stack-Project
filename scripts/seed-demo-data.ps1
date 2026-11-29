# Adds demo restaurants and menu items THROUGH THE API GATEWAY (real Restaurant Service endpoints).
# Idempotent: skips anything that already exists by name. Never updates or deletes existing rows.
#
# Test account used for seeding (created through Auth Service if missing):
#   username: demo_customer   password: Demo@12345
#
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\seed-demo-data.ps1
$ErrorActionPreference = 'Stop'
$G = 'http://localhost:8080/api'
$cred = @{ username = 'demo_customer'; password = 'Demo@12345' }

try {
    $token = Invoke-RestMethod "$G/auth/login" -Method Post -ContentType 'application/json' -Body ($cred | ConvertTo-Json)
} catch {
    Write-Host 'Seed user missing - registering demo_customer via /api/auth/register'
    $reg = $cred + @{ email = 'demo_customer@thaali.test'; fullName = 'Demo Customer' }
    Invoke-RestMethod "$G/auth/register" -Method Post -ContentType 'application/json' -Body ($reg | ConvertTo-Json) | Out-Null
    $token = Invoke-RestMethod "$G/auth/login" -Method Post -ContentType 'application/json' -Body ($cred | ConvertTo-Json)
}
$H = @{ Authorization = "Bearer $token" }

$catalog = @(
    @{ name = 'Spice Garden'; location = 'Vijayawada'; rating = 4.5; menu = @(
        @('Hyderabadi Chicken Biryani', 'Long-grain basmati, dum-cooked with saffron and fried onions', 289),
        @('Paneer Butter Masala', 'Cottage cheese in a rich tomato-cashew gravy', 239),
        @('Garlic Naan', 'Tandoor-baked flatbread brushed with garlic butter', 59),
        @('Andhra Chilli Chicken', 'Fiery Guntur chilli tossed chicken', 259),
        @('Gulab Jamun (2 pcs)', 'Warm milk dumplings in rose-cardamom syrup', 89)) },
    @{ name = 'Napoli Wood Fire'; location = 'Benz Circle, Vijayawada'; rating = 4.3; menu = @(
        @('Margherita Pizza', 'San Marzano tomato, fresh mozzarella, basil', 349),
        @('Farmhouse Pizza', 'Capsicum, onion, mushroom, sweet corn', 399),
        @('Penne Arrabbiata', 'Spicy tomato and garlic sauce', 299),
        @('Tiramisu', 'Espresso-soaked ladyfingers, mascarpone', 229)) },
    @{ name = 'Burger Yard'; location = 'MG Road, Vijayawada'; rating = 4.1; menu = @(
        @('Classic Smash Burger', 'Double patty, cheddar, house sauce', 249),
        @('Crispy Veg Burger', 'Potato-pea patty, lettuce, chipotle mayo', 179),
        @('Peri Peri Fries', 'Skin-on fries with peri peri dust', 129),
        @('Cold Coffee Shake', 'Thick blended coffee with ice cream', 149)) },
    @{ name = 'Dosa Darbar'; location = 'Labbipet, Vijayawada'; rating = 4.6; menu = @(
        @('Masala Dosa', 'Crisp rice crepe, potato masala, chutneys, sambar', 119),
        @('Ghee Podi Idli', 'Mini idlis tossed in ghee and gunpowder', 99),
        @('Medu Vada (2 pcs)', 'Crispy lentil fritters', 79),
        @('Filter Coffee', 'Traditional decoction with frothy milk', 49)) }
)

$existing = @(Invoke-RestMethod "$G/restaurants" -Headers $H)
foreach ($r in $catalog) {
    $rest = $existing | Where-Object { $_.name -eq $r.name } | Select-Object -First 1
    if (-not $rest) {
        $body = @{ name = $r.name; location = $r.location; rating = $r.rating } | ConvertTo-Json
        $rest = Invoke-RestMethod "$G/restaurants" -Method Post -Headers $H -ContentType 'application/json' -Body $body
        Write-Host "Created restaurant #$($rest.restaurantId) $($r.name)"
    } else { Write-Host "Restaurant exists: #$($rest.restaurantId) $($r.name)" }

    $menu = @(Invoke-RestMethod "$G/restaurants/$($rest.restaurantId)/menu" -Headers $H)
    foreach ($m in $r.menu) {
        if ($menu | Where-Object { $_.name -eq $m[0] }) { continue }
        $body = @{ name = $m[0]; description = $m[1]; price = $m[2]; available = $true } | ConvertTo-Json
        Invoke-RestMethod "$G/restaurants/$($rest.restaurantId)/menu" -Method Post -Headers $H -ContentType 'application/json' -Body $body | Out-Null
        Write-Host "   + $($m[0])"
    }
}
Write-Host "`nDone." -ForegroundColor Green
