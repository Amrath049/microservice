-- Create databases for each microservice
CREATE DATABASE order_db;
CREATE DATABASE payment_db;
CREATE DATABASE restaurant_db;
CREATE DATABASE delivery_db;

-- Connect to order_db and create standard tables (the container startup allows multiple CREATE DATABASE commands, but separate schemas or databases is standard)
-- Note: NestJS TypeORM will synchronize tables, but creating the database here is crucial.
