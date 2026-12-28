import mongoose from "mongoose";

const { DB_PASS, DB_USER, DB_IP, DB_PORT, DB_NAME } = process.env;
const uri = `mongodb://${encodeURIComponent(DB_USER!)}:${encodeURIComponent(DB_PASS!)}@${DB_IP}:${DB_PORT}/${DB_NAME}?authSource=admin`;

export async function connectToOdysseyDB() {
    try{
        await mongoose.connect(uri);
        console.log("connected to dbs");
        
    }catch (error) {
        console.error("Failed to connect to OdysseyDB:", error);
        process.exit(1);
    }
};