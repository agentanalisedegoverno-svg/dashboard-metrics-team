// Inicia o Swagger UI com as duas especificações (a de leitura aparece primeiro). Arquivo externo por causa da política de segurança (CSP).
window.ui = SwaggerUIBundle({
  urls: [
    { url: 'leitura.json', name: 'Somente leitura (recomendada para IA)' },
    { url: 'completa.json', name: 'Completa (inclui criação de oportunidades)' },
  ],
  'urls.primaryName': 'Somente leitura (recomendada para IA)',
  dom_id: '#swagger-ui',
  deepLinking: true,
  persistAuthorization: false,
  tryItOutEnabled: false,
  docExpansion: 'list',
  defaultModelsExpandDepth: 0,
})