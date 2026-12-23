"""WSGI entry point for running the inference API under a production web server (gunicorn, mod_wsgi)."""
import os
import sys

# This folder, wherever the app is installed (was hard-coded to /var/www/nemours-fhir-obesity/inference/).
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from main import app

application = app
