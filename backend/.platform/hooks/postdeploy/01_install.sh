#!/bin/bash
set -xe

# install pnpm globally on the EC2
npm install -g pnpm@9

# install production dependencies
pnpm install --prod