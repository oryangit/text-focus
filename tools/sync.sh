#!/bin/sh
# Refreshes the demo's copies of the extension's scripts.
cd "$(dirname "$0")/.." && cp extension/ui.js extension/tables.js extension/card.js extension/textfocus.js extension/context.js demo/
