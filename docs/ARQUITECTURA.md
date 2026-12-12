# Arquitectura

```mermaid
flowchart TB
  Dev["Cloud Shell Editor"] --> Git["GitHub"]
  Dev --> Hosting["Firebase Hosting: React y TypeScript"]
  Dev --> API["Cloud Run: Node.js y Express"]
  Browser["Navegador"] --> Hosting
  Browser --> Auth["Firebase Authentication"]
  Hosting -->|"API con ID token"| API
  API -->|"Verifica identidad"| Auth
  API --> DB["Google Cloud Firestore"]
```

La interfaz usa Firebase Authentication para iniciar sesión. Express verifica el token, el perfil activo y el rol. Firestore no admite escrituras directas del navegador: las operaciones de inventario pasan por la API.

| Colección | Responsabilidad |
| --- | --- |
| `products` | Información del producto, saldo, mínimo y estado |
| `productCodes` | Reserva de códigos únicos |
| `movements` | Historial confirmado con fecha, responsable, motivo y saldos |
| `operations` | Clave, huella y respuesta original de cada solicitud |
| `users` | Perfil y rol asociado al UID de Firebase |
| `system/access` | Contador transaccional de administradores activos |
| `categories` | Categorías de productos |
| `audit` | Registro de cambios administrativos |

Los precios se guardan en centavos y las existencias como enteros. Las consultas usan índices y cursores. La marca `isLowStock` se actualiza al cambiar el saldo o el mínimo. Los movimientos conservan la información histórica aunque después cambie el producto.

Las reglas de Firestore bloquean el acceso de clientes. El Admin SDK se autoriza mediante IAM y Application Default Credentials, sin claves privadas en el repositorio. El despliegue incorpora el commit de GitHub para comprobar qué versión se publicó.
