FROM node:20-alpine as build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# Этап запуска через Nginx
FROM nginx:stable-alpine
# Копируем билд из первого этапа в папку Nginx
COPY --from=build /app/dist /usr/share/nginx/html
# Копируем кастомный конфиг, если нужен (опционально)
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]