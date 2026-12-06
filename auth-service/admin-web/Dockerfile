FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .

ARG VITE_OIDC_ISSUER=http://localhost:8080
ARG VITE_ADMIN_CLIENT_ID=dsh-admin
ARG VITE_REDIRECT_URI=http://localhost:5173/callback
ARG VITE_API_BASE_URL=http://localhost:8080
ENV VITE_OIDC_ISSUER=$VITE_OIDC_ISSUER \
    VITE_ADMIN_CLIENT_ID=$VITE_ADMIN_CLIENT_ID \
    VITE_REDIRECT_URI=$VITE_REDIRECT_URI \
    VITE_API_BASE_URL=$VITE_API_BASE_URL

RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
