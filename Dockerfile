FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install
COPY servicos/whatsapp/package.json servicos/whatsapp/package-lock.json* servicos/whatsapp/
RUN npm install --prefix servicos/whatsapp

COPY . .
# NEXT_PUBLIC_* e embutida no build: passe como build arg
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
RUN npm run build

ENV NODE_ENV=production
ENV PEGA_HOST=0.0.0.0
ENV WHATSAPP_DATA_DIR=/app/whatsapp-dados
EXPOSE 3000
CMD ["npm", "run", "tudo"]
