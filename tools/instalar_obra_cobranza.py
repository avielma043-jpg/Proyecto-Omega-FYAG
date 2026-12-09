"""Conecta Obras finalizadas con Finanzas Fase 1. No destruye cambios ajenos.

Ejecutar DESDE LA RAÍZ DEL REPOSITORIO: python tools/instalar_obra_cobranza.py
El ZIP se debe extraer antes. Crea respaldos de cada archivo original.
"""
from pathlib import Path
from datetime import datetime
import shutil

ROOT = Path(__file__).resolve().parent.parent


def insertar(codigo, original, reemplazo, nombre):
    if reemplazo in codigo:
        return codigo
    if codigo.count(original) != 1:
        raise RuntimeError(f'{nombre}: estructura desconocida. No se modificó ningún archivo.')
    return codigo.replace(original, reemplazo, 1)


def cambios():
    archivos = {
        'Backend/finanzas/urls.py': None,
        'Backend/finanzas/views.py': None,
        'Frontend/src/FinanzasCobrosReal.jsx': None,
        'Frontend/src/ObrasReal.jsx': None,
    }
    for archivo in archivos:
        p = ROOT / archivo
        if not p.is_file():
            raise RuntimeError(f'No está {archivo}. Instala primero Finanzas Fase 1 y comprueba la rama actual.')
        archivos[archivo] = p.read_text(encoding='utf-8')
    resultado = {}

    ruta = 'Backend/finanzas/urls.py'
    c = archivos[ruta]
    c = insertar(c, "app_name = 'finanzas'",
        "from .views_obras_cobro import ObrasPendientesCobroAPIView, RegistrarVentaDesdeObraAPIView\n\napp_name = 'finanzas'", ruta)
    c = insertar(c, 'urlpatterns = [',
        "urlpatterns = [\n    path('obras-por-facturar/', ObrasPendientesCobroAPIView.as_view(), name='obras_por_facturar'),\n    path('documentos/desde-obra/', RegistrarVentaDesdeObraAPIView.as_view(), name='registrar_venta_desde_obra'),", ruta)
    resultado[ruta] = c

    ruta = 'Backend/finanzas/views.py'
    c = archivos[ruta]
    busqueda = '    def perform_create(self, serializer):\n        doc = serializer.save(creado_por=self.request.user)'
    reemplazo = '''    def perform_create(self, serializer):
        # Un mismo trabajo no puede tener dos documentos vigentes por error.
        obra = serializer.validated_data.get('id_obra')
        if obra is not None:
            from obras.models import Obra
            Obra.objects.select_for_update().get(pk=obra.pk)
            if DocumentoVenta.objects.filter(id_obra_id=obra.pk, estado=DocumentoVenta.VIGENTE).exists():
                raise ValidationError({'id_obra': 'Esta obra ya tiene un documento de venta vigente.'})
        doc = serializer.save(creado_por=self.request.user)'''
    c = insertar(c, busqueda, reemplazo, ruta)
    resultado[ruta] = c

    ruta = 'Frontend/src/FinanzasCobrosReal.jsx'
    c = archivos[ruta]
    c = insertar(c, "import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';",
        "import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';\nimport ObrasParaCobrar from './ObrasParaCobrar';", ruta)
    c = insertar(c, '    <div className="fin-indicadores">',
        '    <ObrasParaCobrar onRegistrado={actualizar} />\n    <div className="fin-indicadores">', ruta)
    resultado[ruta] = c

    ruta = 'Frontend/src/ObrasReal.jsx'
    c = archivos[ruta]
    c = insertar(c, 'import React, { useCallback, useEffect, useMemo, useState } from "react";',
        'import React, { useCallback, useEffect, useMemo, useState } from "react";\nimport { useNavigate } from "react-router-dom";', ruta)
    c = insertar(c, 'export default function ObrasReal() {',
        'export default function ObrasReal() {\n  const navigate = useNavigate();', ruta)
    boton = '''        {obraElegida.estado === "Finalizada" && ["Administrador General", "Administración"].includes(sesion?.nombre_rol) && (
          <div className="card" style={{ margin: "14px 0", borderLeft: "4px solid #158b68" }}>
            <h3>Obra finalizada: preparar cobro</h3>
            <p className="helper">El trabajo está terminado. Si aún no tiene una venta registrada, Finanzas la mostrará como pendiente de facturación. El cliente no se considera pagado automáticamente.</p>
            <button className="btn primary" type="button" onClick={() => navigate(`/finance?obra=${obraElegida.id}`)}>
              Ir a Finanzas y preparar cobro
            </button>
          </div>
        )}

        <ObrasOperaciones key={obraElegida.id} obra={obraElegida} sesion={sesion} />'''
    c = insertar(c, '        <ObrasOperaciones key={obraElegida.id} obra={obraElegida} sesion={sesion} />', boton, ruta)
    resultado[ruta] = c

    return [(ROOT / ruta, archivos[ruta], actualizado) for ruta, actualizado in resultado.items()]


def main():
    archivos_nuevos = [
        'Backend/finanzas/views_obras_cobro.py',
        'Backend/finanzas/tests_obras_cobro.py',
        'Frontend/src/ObrasParaCobrar.jsx',
        'Frontend/src/obras-cobranza.css',
        'Frontend/src/services/obrasCobranzaApi.js',
    ]
    for archivo in archivos_nuevos:
        if not (ROOT / archivo).exists():
            raise RuntimeError(f'No se encontró {archivo}. Extrae primero el ZIP en la raíz.')
    lista = cambios()  # Validación COMPLETA antes de escribir.
    if all(antes == despues for _, antes, despues in lista):
        print('La integración ya estaba aplicada. No se modificó ningún archivo.')
        return
    respaldo = Path.home() / 'Downloads' / ('Omega_Respaldo_Obra_Cobranza_' + datetime.now().strftime('%Y%m%d_%H%M%S'))
    respaldo.mkdir(parents=True, exist_ok=True)
    for archivo, antes, despues in lista:
        if antes != despues:
            destino = respaldo / archivo.relative_to(ROOT)
            destino.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(archivo, destino)
            archivo.write_text(despues, encoding='utf-8')
            print('Integrado:', archivo.relative_to(ROOT))
    print('Respaldos en:', respaldo)
    print('Ahora ejecuta manage.py check y npm run build. No hay migraciones nuevas.')


if __name__ == '__main__':
    main()
