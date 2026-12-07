import os
from backend import create_app
from backend.config import describe_database_target

app = create_app()

if __name__ == '__main__':
    host = os.environ.get('HOST', '0.0.0.0').strip() or '0.0.0.0'
    port = int(os.environ.get('PORT', '8080'))
    db_info = describe_database_target(app.config['DATABASE_URL'])
    print(f'[Simulador PDA] Base de datos activa: {db_info}')
    print(f'[Simulador PDA] Servidor web disponible en http://localhost:{port}')
    app.run(host=host, port=port, debug=False)
