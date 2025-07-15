# Use Node.js base image
FROM node:20

# Set working directory
WORKDIR /app

# Copy backend files
COPY . .

# Install backend dependencies
RUN npm install

# Run the server
CMD ["npm", "start"]
