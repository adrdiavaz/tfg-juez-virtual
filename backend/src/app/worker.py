from procrastinate import App, PsycopgConnector
from sqlalchemy.engine import make_url

from app.core.config import settings

app = App(
    connector=PsycopgConnector(
        conninfo=make_url(settings.database_url)
        .set(drivername="postgresql")
        .render_as_string(hide_password=False)
    ),
    import_paths=["app.modules.evaluation.tasks"],
    worker_defaults={"delete_jobs": "successful"},
)
