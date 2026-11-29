# Customer website + jury dashboard, built once and served by nginx, which also reverse-proxies /api to the gateway.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Links shown in the footer / dashboard (the Swagger UI is proxied through nginx, so a relative URL works).
ARG VITE_EUREKA_DASHBOARD_URL=http://localhost:8761
ARG VITE_SWAGGER_URL=/swagger-ui.html
ENV VITE_EUREKA_DASHBOARD_URL=$VITE_EUREKA_DASHBOARD_URL \
    VITE_SWAGGER_URL=$VITE_SWAGGER_URL
RUN npm run build

FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
