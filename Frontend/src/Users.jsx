import React, { useState } from 'react';
import { PageHeading, Tag, FormField } from './ui';
import './usuarios-simples.css';
// OMEGA_USUARIOS_SIMPLIFICADOS
import { createUser, editUser } from './api';
import { puedeEditarUsuario, rolesAsignables } from './access.js';

export default function Users({ role, users, roles, loading, error, refreshUsers, toast, expireSession }) {
  const [search,setSearch]=useState('');
  const [selected,setSelected]=useState(null);
  const [saving,setSaving]=useState(false);
  const [submitError,setSubmitError]=useState('');
  const allowedRoles = rolesAsignables(role, roles);
  const filtered=users.filter(u=>`${u.username} ${u.first_name} ${u.last_name} ${u.rut} ${u.nombre_rol}`.toLowerCase().includes(search.toLowerCase()));
  const create=selected?.type==='create';
  const editing=selected?.type==='edit';
  const item=editing?users.find(u=>String(u.id_usuario)===String(selected.id)):null;
  const formAllowed = allowedRoles.length > 0 && (create || puedeEditarUsuario(role, item, roles));
  const defaultRole = create ? allowedRoles[0]?.id_rol : item?.rol;

  async function submit(e) {
    e.preventDefault();
    if (loading || saving) return;
    if (!formAllowed) {
      setSubmitError('Tu perfil no tiene permiso para guardar cambios en esta cuenta.');
      return;
    }
    const form=new FormData(e.currentTarget);
    const selectedRole = form.get('rol');
    if (!allowedRoles.some((option) => String(option.id_rol) === selectedRole)) {
      setSubmitError('Selecciona un rol que tu perfil tenga permitido asignar.');
      return;
    }
    const payload={
      first_name:String(form.get('first_name')||'').trim(),
      last_name:String(form.get('last_name')||'').trim(),
      email:String(form.get('email')||'').trim(),
      rol:Number(selectedRole),
      estado_activo:form.get('estado_activo')==='true'
    };
    if (create) {
      payload.username=String(form.get('username')||'').trim();
      payload.rut=String(form.get('rut')||'').trim();
    }
    const password=String(form.get('password')||'');
    if(password)payload.password=password;
    if(create&&!password){setSubmitError('Debes establecer una contraseña para crear el usuario.');return;}
    setSaving(true);setSubmitError('');
    try {
      if(create)await createUser(payload);
      else await editUser(item.id_usuario,payload);
      setSelected(null);
      toast(create?'Usuario creado correctamente.':'Usuario actualizado correctamente.');
      await refreshUsers();
    } catch (err) {
      setSubmitError(err.message);
      if(/sesión ha vencido/i.test(err.message))expireSession();
    } finally {setSaving(false);}
  }
  return <>
    <PageHeading title="Usuarios y permisos" description="Administra las cuentas y los accesos de tu equipo." actions={<>
      <button className="btn ghost" onClick={refreshUsers} disabled={loading || saving}>↻ Actualizar</button>
      <button className="btn primary" onClick={()=>{setSelected({type:'create'});setSubmitError('')}} disabled={loading || saving || !allowedRoles.length}>+ Crear usuario</button>
    </>}/>
    {formAllowed&&<section className="card omega-usuario-form" role="region" aria-label={create ? 'Crear usuario' : 'Editar usuario'}>
      <div className="page-heading"><h3>{create ? 'Crear usuario' : `Editar usuario · ${item?.username || ''}`}</h3><button type="button" className="btn ghost" disabled={saving} onClick={()=>setSelected(null)}>Cerrar</button></div>
      <form onSubmit={submit} key={create?'new':item?.id_usuario}>
        <div className="form-grid">
          <FormField label="Usuario"><input className="form-control" name="username" defaultValue={item?.username||''} disabled={editing} required maxLength={150}/></FormField>
          <FormField label="RUT"><input className="form-control" name="rut" defaultValue={item?.rut||''} disabled={editing} required maxLength={12}/></FormField>
          <FormField label="Nombre"><input className="form-control" name="first_name" defaultValue={item?.first_name||''} maxLength={150}/></FormField>
          <FormField label="Apellido"><input className="form-control" name="last_name" defaultValue={item?.last_name||''} maxLength={150}/></FormField>
          <FormField label="Correo electrónico" full><input className="form-control" name="email" type="email" defaultValue={item?.email||''}/></FormField>
          <FormField label="Rol">
            <select className="form-control" name="rol" required defaultValue={allowedRoles.some((option) => String(option.id_rol) === String(defaultRole)) ? defaultRole : ''}>
              <option value="" disabled>Selecciona un rol</option>
              {allowedRoles.map(r=><option key={r.id_rol} value={r.id_rol}>{r.nombre_rol}</option>)}
            </select>
          </FormField>
          <FormField label="Estado"><select className="form-control" name="estado_activo" defaultValue={String(item?.estado_activo??true)}><option value="true">Activo</option><option value="false">Inactivo</option></select></FormField>
          <FormField label={create?'Contraseña inicial':'Nueva contraseña (opcional)'} full><input type="password" className="form-control" name="password" autoComplete="new-password" required={create} minLength={8}/></FormField>
        </div>
        {submitError&&<div className="error-banner" role="alert">{submitError}</div>}
        <div className="modal-footer"><button type="button" className="btn ghost" disabled={saving} onClick={()=>setSelected(null)}>Cancelar</button><button className="btn primary" disabled={saving || loading}>{saving?'Guardando…':create?'Crear usuario':'Guardar cambios'}</button></div>
      </form>
    </section>}
    <div className="card"><div className="toolbar"><input className="form-control search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar por usuario, RUT o rol" aria-label="Buscar usuarios"/><span className="helper">{users.length} usuarios registrados</span></div>
      {loading&&<div className="test-banner" role="status">Cargando usuarios y roles…</div>}
      {error&&<div className="error-banner" role="alert">{error} Pulsa «Actualizar» para volver a intentar.</div>}
      <div className="table-wrap omega-usuarios-tabla">
        <table className="data-table">
          <thead><tr><th>Usuario</th><th>RUT</th><th>Email</th><th>Perfil</th><th>Estado</th><th>Acciones</th></tr></thead>
          <tbody>
            {filtered.map((u) => (
              <tr key={u.id_usuario}>
                <td><b>{u.username}</b><small>{`${u.first_name || ''} ${u.last_name || ''}`.trim() || 'Sin nombre'}</small></td>
                <td>{u.rut}</td><td>{u.email || '—'}</td><td>{u.nombre_rol || '—'}</td>
                <td><Tag value={u.estado_activo ? 'Activo' : 'Inactivo'} /></td>
                <td>
                  {puedeEditarUsuario(role, u, roles) ? (
                    <button className="btn tiny subtle" disabled={loading || saving || !allowedRoles.length} onClick={() => {
                      setSelected({ type: 'edit', id: u.id_usuario });
                      setSubmitError('');
                    }}>Editar</button>
                  ) : <span>Sin permiso para editar</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading&&!error&&!filtered.length&&<div className="empty">No hay usuarios para mostrar.</div>}
    </div>

  </>;
}
