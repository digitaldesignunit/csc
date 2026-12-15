# Uberspace Configuration Files

This folder contains files for configuration of a [Uberspace](https://uberspace.de/en/) web server running the _CSC_ backend and frontend.

- `deployment/`: the one-time setup of the server, the deploy scripts, the maintenance and read-only modes.
- `etc/services.d/`: templates of the two supervisord services.
- `crontab/`: the production crontab.
- `bin/`: `csc_dump.sh`, the database dump.
- `html/`: the `.htaccess` files of the Apache layer and the maintenance page.
- `mail/`: the mail filter of the no-reply mailbox.
- `.bash_profile.example`: the environment of the shell and the cron jobs.