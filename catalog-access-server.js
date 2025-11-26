/**
 * Servidor para manejar el acceso al catálogo
 * Este servidor recibe los datos del formulario y los guarda en Shopify
 */

const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// ========================================
// CONFIGURACIÓN - EDITA ESTOS VALORES
// ========================================
const CONFIG = {
    shopifyStore: process.env.SHOPIFY_STORE || 'edd1d3-20.myshopify.com',
    shopifyAccessToken: process.env.SHOPIFY_ACCESS_TOKEN,
    apiVersion: process.env.API_VERSION || '2024-10',
    port: process.env.PORT || 3000
};

// ========================================
// ENDPOINT PRINCIPAL
// ========================================
app.post('/api/catalog-access', async (req, res) => {
    try {
        console.log('📥 Solicitud recibida:', req.body);
        
        const { nombre, email, telefono, catalogo } = req.body;
        
        // Validación de datos
        if (!nombre || !email || !telefono) {
            return res.status(400).json({
                success: false,
                message: 'Faltan datos requeridos (nombre, email, telefono)'
            });
        }

        // Validar formato de email
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return res.status(400).json({
                success: false,
                message: 'Email inválido'
            });
        }

        // Separar nombre y apellido
        const nombreParts = nombre.trim().split(' ');
        const firstName = nombreParts[0];
        const lastName = nombreParts.slice(1).join(' ') || '';

        // Verificar si el cliente ya existe
        const existingCustomer = await buscarClientePorEmail(email);
        
        if (existingCustomer) {
            // Actualizar cliente existente
            const updated = await actualizarCliente(existingCustomer.id, {
                firstName,
                lastName,
                phone: telefono,
                catalogo: catalogo || 'Catalogo2-0'
            });
            
            return res.json({
                success: true,
                message: 'Cliente actualizado exitosamente',
                customerId: existingCustomer.id,
                isNew: false
            });
        } else {
            // Crear nuevo cliente
            const newCustomer = await crearCliente({
                firstName,
                lastName,
                email,
                phone: telefono,
                catalogo: catalogo || 'Catalogo2-0'
            });
            
            return res.json({
                success: true,
                message: 'Cliente creado exitosamente',
                customerId: newCustomer.id,
                isNew: true
            });
        }

    } catch (error) {
        console.error('❌ Error:', error);
        res.status(500).json({
            success: false,
            message: 'Error interno del servidor',
            error: error.message
        });
    }
});

// ========================================
// FUNCIONES AUXILIARES
// ========================================

/**
 * Buscar cliente por email en Shopify
 */
async function buscarClientePorEmail(email) {
    try {
        const url = `https://${CONFIG.shopifyStore}/admin/api/${CONFIG.apiVersion}/customers/search.json?query=email:${email}`;
        
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'X-Shopify-Access-Token': CONFIG.shopifyAccessToken,
                'Content-Type': 'application/json'
            }
        });

        const data = await response.json();
        
        if (data.customers && data.customers.length > 0) {
            return data.customers[0];
        }
        
        return null;
    } catch (error) {
        console.error('Error al buscar cliente:', error);
        return null;
    }
}

/**
 * Crear nuevo cliente en Shopify
 */
async function crearCliente({ firstName, lastName, email, phone, catalogo }) {
    const url = `https://${CONFIG.shopifyStore}/admin/api/${CONFIG.apiVersion}/customers.json`;
    
    const customerData = {
        customer: {
            first_name: firstName,
            last_name: lastName,
            email: email,
            phone: phone,
            verified_email: false,
            tags: `catalog-access, ${catalogo}, fecha-${new Date().toISOString().split('T')[0]}`,
            note: `Acceso solicitado al catálogo: ${catalogo}\nFecha: ${new Date().toLocaleString('es-MX')}`,
            send_email_welcome: false
        }
    };

    let response = await fetch(url, {
        method: 'POST',
        headers: {
            'X-Shopify-Access-Token': CONFIG.shopifyAccessToken,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(customerData)
    });

    let data = await response.json();
    
    // Si hay error de teléfono duplicado, intentar sin teléfono
    if (!response.ok && data.errors && data.errors.phone) {
        console.log('⚠️  Teléfono duplicado, reintentando sin teléfono...');
        
        // Remover el teléfono y reintentar
        delete customerData.customer.phone;
        
        response = await fetch(url, {
            method: 'POST',
            headers: {
                'X-Shopify-Access-Token': CONFIG.shopifyAccessToken,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(customerData)
        });
        
        data = await response.json();
    }
    
    if (!response.ok) {
        const errorMsg = typeof data.errors === 'object' 
            ? JSON.stringify(data.errors) 
            : (data.errors || 'Error al crear cliente en Shopify');
        console.error('❌ Error de Shopify:', errorMsg);
        throw new Error(errorMsg);
    }

    console.log('✅ Cliente creado:', data.customer.id);
    return data.customer;
}

/**
 * Actualizar cliente existente
 */
async function actualizarCliente(customerId, { firstName, lastName, phone, catalogo }) {
    const url = `https://${CONFIG.shopifyStore}/admin/api/${CONFIG.apiVersion}/customers/${customerId}.json`;
    
    // Obtener datos actuales del cliente
    const currentResponse = await fetch(url, {
        method: 'GET',
        headers: {
            'X-Shopify-Access-Token': CONFIG.shopifyAccessToken,
            'Content-Type': 'application/json'
        }
    });
    
    const currentData = await currentResponse.json();
    const currentTags = currentData.customer.tags || '';
    
    // Agregar nuevo tag si no existe
    const tagsArray = currentTags.split(',').map(t => t.trim());
    const newTag = `${catalogo}-${new Date().toISOString().split('T')[0]}`;
    
    if (!tagsArray.includes(newTag)) {
        tagsArray.push(newTag);
    }
    
    // Actualizar
    const updateData = {
        customer: {
            id: customerId,
            first_name: firstName,
            last_name: lastName,
            phone: phone,
            tags: tagsArray.join(', '),
            note: currentData.customer.note + `\nNuevo acceso: ${catalogo} - ${new Date().toLocaleString('es-MX')}`
        }
    };

    let response = await fetch(url, {
        method: 'PUT',
        headers: {
            'X-Shopify-Access-Token': CONFIG.shopifyAccessToken,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(updateData)
    });

    let data = await response.json();
    
    // Si hay error de teléfono duplicado, intentar sin teléfono
    if (!response.ok && data.errors && data.errors.phone) {
        console.log('⚠️  Teléfono duplicado en actualización, reintentando sin teléfono...');
        
        // Remover el teléfono y reintentar
        delete updateData.customer.phone;
        
        response = await fetch(url, {
            method: 'PUT',
            headers: {
                'X-Shopify-Access-Token': CONFIG.shopifyAccessToken,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(updateData)
        });
        
        data = await response.json();
    }
    
    if (!response.ok) {
        const errorMsg = typeof data.errors === 'object' 
            ? JSON.stringify(data.errors) 
            : (data.errors || 'Error al actualizar cliente en Shopify');
        console.error('❌ Error de Shopify:', errorMsg);
        throw new Error(errorMsg);
    }

    console.log('✅ Cliente actualizado:', customerId);
    return data.customer;
}

// ========================================
// ENDPOINT DE SALUD
// ========================================
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        config: {
            store: CONFIG.shopifyStore,
            apiVersion: CONFIG.apiVersion
        }
    });
});

// ========================================
// INICIAR SERVIDOR
// ========================================
app.listen(CONFIG.port, () => {
    console.log('🚀 Servidor iniciado');
    console.log(`📍 URL: http://localhost:${CONFIG.port}`);
    console.log(`🏪 Tienda: ${CONFIG.shopifyStore}`);
    console.log('');
    console.log('Endpoints disponibles:');
    console.log(`  POST http://localhost:${CONFIG.port}/api/catalog-access`);
    console.log(`  GET  http://localhost:${CONFIG.port}/health`);
    console.log('');
    console.log('⚠️  Recuerda configurar el ACCESS TOKEN en CONFIG.shopifyAccessToken');
});

// Manejo de errores no capturados
process.on('unhandledRejection', (error) => {
    console.error('❌ Error no manejado:', error);
});
