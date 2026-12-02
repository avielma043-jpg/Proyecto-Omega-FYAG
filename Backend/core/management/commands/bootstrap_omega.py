"""Crea los seis roles y, opcionalmente, un administrador con contraseña interactiva."""

import re
from getpass import getpass

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.models import Rol, Usuario


class Command(BaseCommand):
    help = "Prepara los roles de FYAG y crea opcionalmente un administrador nuevo."

    def add_arguments(self, parser):
        parser.add_argument("--admin-username", help="Nombre de un nuevo usuario administrador")
        parser.add_argument("--admin-rut", help="RUT del nuevo administrador, sin puntos")

    @transaction.atomic
    def handle(self, *args, **options):
        username = (options["admin_username"] or "").strip()
        rut = (options["admin_rut"] or "").strip().upper()
        if bool(username) != bool(rut):
            raise CommandError("Indica --admin-username y --admin-rut juntos, o ninguno.")
        if rut and not re.fullmatch(r"\d{7,8}-[\dK]", rut):
            raise CommandError("Formato de RUT inválido. Ejemplo: 12345678-9")

        nuevos = 0
        for nombre, _ in Rol.ROLES_CHOICES:
            _, creado = Rol.objects.get_or_create(nombre_rol=nombre)
            nuevos += int(creado)
        self.stdout.write(self.style.SUCCESS(f"Roles disponibles: {len(Rol.ROLES_CHOICES)} ({nuevos} nuevos)."))

        if not username:
            self.stdout.write("No se creó ningún usuario. Usa --admin-username y --admin-rut si necesitas uno.")
            return
        if Usuario.objects.filter(username=username).exists():
            self.stdout.write(self.style.WARNING(f"El usuario '{username}' ya existe; no se modificó."))
            return
        if Usuario.objects.filter(rut=rut).exists():
            raise CommandError("Ese RUT ya pertenece a otro usuario. No se hicieron cambios.")

        password = getpass("Contraseña para el nuevo administrador: ")
        confirmation = getpass("Repite la contraseña: ")
        if password != confirmation:
            raise CommandError("Las contraseñas no coinciden; no se creó la cuenta.")
        try:
            validate_password(password)
        except ValidationError as exc:
            raise CommandError("Contraseña no aceptada: " + "; ".join(exc.messages)) from exc

        rol = Rol.objects.get(nombre_rol=Rol.ADMIN_GENERAL)
        Usuario.objects.create_superuser(
            username=username, rut=rut, rol=rol, password=password, email=""
        )
        self.stdout.write(self.style.SUCCESS(f"Administrador '{username}' creado correctamente."))
