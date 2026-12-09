"""Instala Finanzas Fase 1 sobre archivos originales, sin sobreescribir el portal ni Obras.

Ejecutar desde la raíz del repositorio: python tools/instalar_finanzas_fase1.py
Precondición: los archivos del ZIP ya fueron extraídos desde la raíz.
"""
from pathlib import Path
from datetime import datetime
import shutil

ROOT = Path(__file__).resolve().parent.parent


def parchear(texto, viejo, nuevo, etiqueta):
    if nuevo in texto:
        return texto, False
    if texto.count(viejo) != 1:
        raise RuntimeError(f'{etiqueta}: no se encontró UNA coincidencia del código esperado. No se cambia ningún archivo.')
    return texto.replace(viejo, nuevo, 1), True


def cambios():
    result = []
    settings_path = ROOT / 'Backend/Omega/settings.py'
    urls_path = ROOT / 'Backend/Omega/urls.py'
    react_path = ROOT / 'Frontend/src/ClientesFinanzasReal.jsx'

    settings = settings_path.read_text(encoding='utf-8')
    if "'finanzas'," in settings or '"finanzas",' in settings:
        nuevo_settings = settings
    elif '    "obras",' in settings:
        nuevo_settings, _ = parchear(settings, '    "obras",', '    "obras",\n    "finanzas",', 'settings.py')
    else:
        nuevo_settings, _ = parchear(settings, "    'obras',", "    'obras',\n    'finanzas',", 'settings.py')
    result.append((settings_path, settings, nuevo_settings))

    urls = urls_path.read_text(encoding='utf-8')
    if 'include("finanzas.urls")' in urls or "include('finanzas.urls')" in urls:
        nuevo_urls = urls
    else:
        nuevo_urls, _ = parchear(urls, '    path("api/obras/", include("obras.urls")),',
                                     '    path("api/obras/", include("obras.urls")),\n\n    path("api/finanzas/", include("finanzas.urls")),', 'urls.py')
    result.append((urls_path, urls, nuevo_urls))

    react = react_path.read_text(encoding='utf-8')
    if "import FinanzasCobrosReal from './FinanzasCobrosReal';" not in react:
        end_import = react.index('\n', react.index('import React')) + 1
        react = react[:end_import] + "import FinanzasCobrosReal from './FinanzasCobrosReal';\n" + react[end_import:]
    if '<FinanzasCobrosReal />' not in react:
        anchor = '\n    </div>\n  );\n}'
        if react.count(anchor) != 1:
            raise RuntimeError('ClientesFinanzasReal.jsx: cambió la estructura final del componente; revisa manualmente antes de instalar.')
        react = react.replace(anchor, '\n      <FinanzasCobrosReal />' + anchor, 1)
    original_react = react_path.read_text(encoding='utf-8')
    result.append((react_path, original_react, react))
    return result


def main():
    # Validar todos los puntos de edición antes de escribir el primero.
    prepared = cambios()
    if all(antes == despues for _, antes, despues in prepared):
        print('Finanzas Fase 1 ya está integrada en los tres puntos de montaje. Sin cambios adicionales.')
        return
    respaldo = Path.home() / 'Downloads' / ('Omega_Finanzas_Respaldo_' + datetime.now().strftime('%Y%m%d_%H%M%S'))
    respaldo.mkdir(parents=True, exist_ok=True)
    for archivo, antes, despues in prepared:
        if antes != despues:
            ruta = respaldo / archivo.relative_to(ROOT)
            ruta.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(archivo, ruta)
            archivo.write_text(despues, encoding='utf-8')
            print('Integrado:', archivo.relative_to(ROOT))
    print('Respaldos originales en:', respaldo)
    print('Ahora ejecuta manage.py check y migrate y npm run build.')


if __name__ == '__main__':
    main()
