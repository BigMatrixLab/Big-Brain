.PHONY: help setup dev test lint build

help:
	@echo "Targets: setup dev test lint build"

setup:
	pnpm install

dev:
	pnpm dev

test:
	pnpm test

lint:
	pnpm typecheck

build:
	pnpm build
