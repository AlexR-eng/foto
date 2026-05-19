# Этап 1: Сборка
FROM node:20 AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# Этап 2: Раздача
FROM nginx:alpine
# Копируем билд
COPY --from=build /app/dist /usr/share/nginx/html
# Копируем простейший конфиг (ниже)
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]