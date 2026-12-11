import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useMatch } from 'react-router-dom';
import FormularioSolicitudPublica from './FormularioSolicitudPublica.jsx';
import './portal-publico.css';

const servicios = [
  { titulo: 'Refrigeración industrial', descripcion: 'Diseño e instalación de sistemas de frío para conservar y almacenar productos.', icono: '❄', tipo: 'Proyecto de refrigeración' },
  { titulo: 'Mantenimiento técnico', descripcion: 'Diagnóstico, mantención preventiva y reparación de equipos e instalaciones.', icono: '⚙', tipo: 'Mantención preventiva' },
  { titulo: 'Procesos agroindustriales', descripcion: 'Soluciones de control de temperatura para procesos productivos.', icono: '◈' },
  { titulo: 'Climatización', descripcion: 'Instalación y asistencia técnica para equipos de climatización.', icono: '≈', tipo: 'Climatización' },
];

const pasos = [
  ['Describe tu necesidad', 'Indica qué equipo tienes, dónde está y en qué podemos ayudarte.'],
  ['Revisamos tu solicitud', 'Si corresponde, te contactamos para coordinar una evaluación técnica.'],
  ['Preparamos una propuesta', 'Definimos el alcance y el presupuesto según la evaluación.'],
];

function Marca() {
  return (
    <Link className="fy-marca" to="/" aria-label="Frío y Agroindustria SpA, inicio">
      <span className="fy-emblema" aria-hidden="true">❄</span>
      <span><strong>FRÍO <i>&amp;</i> AGROINDUSTRIA</strong><small>FYAG · CHILLÁN</small></span>
    </Link>
  );
}

function Flecha() {
  return <span aria-hidden="true">↗</span>;
}

export default function PortalPublico() {
  const { pathname, search, hash } = useLocation();
  const esSolicitud = Boolean(useMatch('/solicitar'));
  const tipoInicial = new URLSearchParams(search).get('servicio');
  const [menu, setMenu] = useState(false);
  const botonMenu = useRef(null);

  useEffect(() => {
    document.title = esSolicitud ? 'Solicitar un servicio | Frío y Agroindustria SpA' : 'Frío y Agroindustria SpA | Refrigeración y servicio técnico';
    const destino = hash.slice(1) || (esSolicitud ? 'solicitar' : '');
    if (!destino) {
      window.scrollTo(0, 0);
      return undefined;
    }
    const frame = window.requestAnimationFrame(() => {
      const seccion = document.getElementById(destino);
      seccion?.focus({ preventScroll: true });
      seccion?.scrollIntoView({ block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [esSolicitud, pathname, search, hash]);

  return (
    <div className="fy-portal">
      <a className="fy-salto" href="#fy-contenido">Saltar al contenido</a>
      <header className="fy-cabecera">
        <div className="fy-ancho fy-header-grid" onKeyDown={(event) => {
          if (event.key === 'Escape' && menu) {
            setMenu(false);
            botonMenu.current?.focus();
          }
        }}>
          <Marca />
          <button ref={botonMenu} type="button" className="fy-menu" onClick={() => setMenu((abierto) => !abierto)}
            aria-expanded={menu} aria-controls="fy-navegacion">
            {menu ? 'Cerrar menú' : 'Menú'} <span aria-hidden="true">☰</span>
          </button>
          <nav id="fy-navegacion" className={'fy-navegacion ' + (menu ? 'fy-abierta' : '')} aria-label="Navegación principal"
            onClick={(event) => { if (event.target.closest('a')) setMenu(false); }}>
            <Link to="/#servicios">Servicios</Link>
            <Link to="/#nosotros">Nosotros</Link>
            <Link to="/#contacto">Contacto</Link>
            <Link className="fy-pill fy-pill-nav" to="/solicitar">Solicitar servicio <Flecha /></Link>
          </nav>
        </div>
      </header>

      <main id="fy-contenido" tabIndex={-1}>
        <section className="fy-hero">
          <div className="fy-ancho fy-hero-grid">
            <div className="fy-hero-texto">
              <p className="fy-etiqueta fy-etiqueta-clara">Frío y Agroindustria SpA · Chillán</p>
              <h1>Refrigeración industrial y <em>servicio técnico</em></h1>
              <p>Desarrollamos proyectos de refrigeración y climatización, y realizamos mantenciones para instalaciones y procesos agroindustriales.</p>
              <div className="fy-acciones">
                <Link className="fy-pill fy-pill-principal" to="/solicitar">Solicitar un servicio <Flecha /></Link>
                <Link className="fy-pill fy-pill-secundario" to="/#servicios">Ver servicios</Link>
              </div>
            </div>
            <div className="fy-visual" aria-hidden="true">
              <div className="fy-reticula" />
              <div className="fy-anillo fy-anillo-a" />
              <div className="fy-anillo fy-anillo-b" />
              <div className="fy-maquina">
                <div className="fy-maquina-cabecera"><b className="fy-encendido" /> UNIDAD DE REFRIGERACIÓN</div>
                <div className="fy-ventiladores"><i /><i /></div>
                <div className="fy-maquina-base">▰ ▰ ▰ ▰ ▰ ▰</div>
              </div>
            </div>
          </div>
        </section>

        <section className="fy-seccion fy-ancho" id="servicios" tabIndex={-1}>
          <div className="fy-titulo-fila"><h2>Nuestros servicios</h2></div>
          <div className="fy-servicios">
            {servicios.map(({ titulo, descripcion, icono, tipo }) => (
              <article key={titulo} className="fy-servicio">
                <span className="fy-servicio-icono" aria-hidden="true">{icono}</span>
                <h3>{titulo}</h3>
                <p>{descripcion}</p>
                <Link to={tipo ? '/solicitar?servicio=' + encodeURIComponent(tipo) : '/solicitar'}
                  aria-label={'Solicitar atención: ' + titulo}>Solicitar atención <Flecha /></Link>
              </article>
            ))}
          </div>
        </section>

        <section id="nosotros" className="fy-nosotros" tabIndex={-1}>
          <div className="fy-ancho fy-nosotros-grid">
            <div className="fy-nosotros-texto">
              <h2>Frío y Agroindustria SpA</h2>
              <p>Desde Chillán, desarrollamos proyectos y prestamos servicios técnicos a instalaciones y áreas productivas. Evaluamos cada caso para definir el alcance del trabajo.</p>
            </div>
            <div className="fy-sectores">
              <h3>Áreas de trabajo</h3>
              <ul><li>Agroindustria</li><li>Industria cárnica y pesquera</li><li>Lácteos</li><li>Climatización</li></ul>
            </div>
          </div>
        </section>

        <section id="proceso" className="fy-seccion fy-ancho">
          <div className="fy-titulo-fila"><h2>Cómo solicitar un servicio</h2></div>
          <ol className="fy-pasos">
            {pasos.map(([titulo, descripcion]) => <li key={titulo}><h3>{titulo}</h3><p>{descripcion}</p></li>)}
          </ol>
        </section>

        <section id="solicitar" className="fy-contacto-form" tabIndex={-1} aria-labelledby="fy-solicitar-titulo">
          <div className="fy-ancho fy-contacto-grid">
            <div className="fy-contacto-intro">
              <h2 id="fy-solicitar-titulo">Solicita un servicio</h2>
              <p>Cuéntanos qué necesitas y cómo contactarte. No hace falta crear una cuenta.</p>
              <p>Enviar el formulario registra tu solicitud. La visita y el presupuesto se coordinan después de revisar el caso.</p>
              <p className="fy-aclaracion">Portal de prueba de Proyecto Omega. Utiliza datos de prueba.</p>
            </div>
            <FormularioSolicitudPublica tipoInicial={tipoInicial} />
          </div>
        </section>

        <section className="fy-contacto-final" id="contacto" tabIndex={-1}>
          <div className="fy-ancho">
            <h2>Contacto</h2>
            <div>
              <a href="mailto:contacto@frioyagroindustria.cl">contacto@frioyagroindustria.cl <Flecha /></a>
              <a href="tel:+56981369592">+56 9 8136 9592 <Flecha /></a>
              <a href="tel:+56992869004">+56 9 9286 9004 <Flecha /></a>
            </div>
          </div>
        </section>
      </main>
      <footer className="fy-pie">
        <div className="fy-ancho fy-pie-grid">
          <div><Marca /><p>Refrigeración, agroindustria, climatización y servicio técnico desde Chillán.</p></div>
          <div><Link to="/#servicios">Servicios</Link><Link to="/solicitar">Solicitar servicio</Link></div>
          <div>
            <a href="https://frioyagroindustria.cl">Sitio web de FYAG</a>
            <Link className="fy-ingreso" to="/login">Acceso del personal</Link>
          </div>
        </div>
        <p className="fy-ancho fy-pie-bottom">Proyecto Omega · Portal de prueba</p>
      </footer>
    </div>
  );
}
