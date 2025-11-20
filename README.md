# Catalog Access Server

Servidor para manejar formulario de acceso al catálogo de Shopify.

## Variables de entorno requeridas:

- `SHOPIFY_STORE`: Tu tienda de Shopify (.myshopify.com)
- `SHOPIFY_ACCESS_TOKEN`: Token de acceso de tu Custom App
- `API_VERSION`: 2024-10

## Endpoints:

- `POST /api/catalog-access` - Crear/actualizar cliente
- `GET /health` - Health check
