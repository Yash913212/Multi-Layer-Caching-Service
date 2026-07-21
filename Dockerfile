FROM node:22-alpine

WORKDIR /app

# Copy package configuration
COPY package*.json ./

# Install production dependencies
RUN npm ci --only=production

# Copy source code files
COPY src/ ./src/

# Expose server port
EXPOSE 8080

# Run caching service
CMD ["npm", "start"]
