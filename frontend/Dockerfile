FROM public.ecr.aws/docker/library/node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM public.ecr.aws/docker/library/nginx:1.27-alpine
RUN sed -i 's/application\/javascript\s*js;/application\/javascript js mjs;/' /etc/nginx/mime.types
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY --from=build /app/node_modules/pdfjs-dist/cmaps /usr/share/nginx/html/pdfjs/cmaps
COPY --from=build /app/node_modules/pdfjs-dist/standard_fonts /usr/share/nginx/html/pdfjs/standard_fonts
COPY --from=build /app/node_modules/pdfjs-dist/wasm /usr/share/nginx/html/pdfjs/wasm
EXPOSE 80
