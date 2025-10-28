import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { cartItemSchema, orderSchema, insertUserSchema, insertProductSchema } from "@shared/schema";
import { z } from "zod";
import { sendSignupWebhook } from "./webhook";
import { requireAdmin } from "./middleware/adminAuth";

export async function registerRoutes(app: Express): Promise<Server> {
  app.get("/api/products", async (req, res) => {
    try {
      const products = await storage.getAllProducts();
      res.json(products);
    } catch (error: any) {
      res.status(500).json({ message: "Error fetching products: " + error.message });
    }
  });

  app.get("/api/products/:id", async (req, res) => {
    try {
      const product = await storage.getProductById(req.params.id);
      if (!product) {
        return res.status(404).json({ message: "Product not found" });
      }
      res.json(product);
    } catch (error: any) {
      res.status(500).json({ message: "Error fetching product: " + error.message });
    }
  });

  app.get("/api/cart", async (req, res) => {
    try {
      const sessionId = req.sessionID || "default";
      const cart = await storage.getCart(sessionId);
      res.json(cart);
    } catch (error: any) {
      res.status(500).json({ message: "Error fetching cart: " + error.message });
    }
  });

  app.post("/api/cart", async (req, res) => {
    try {
      const sessionId = req.sessionID || "default";
      const items = z.array(cartItemSchema).parse(req.body);
      const updatedCart = await storage.updateCart(sessionId, items);
      res.json(updatedCart);
    } catch (error: any) {
      res.status(400).json({ message: "Invalid cart data: " + error.message });
    }
  });

  app.delete("/api/cart", async (req, res) => {
    try {
      const sessionId = req.sessionID || "default";
      await storage.clearCart(sessionId);
      res.json({ message: "Cart cleared" });
    } catch (error: any) {
      res.status(500).json({ message: "Error clearing cart: " + error.message });
    }
  });

  app.post("/api/orders", async (req, res) => {
    try {
      const orderData = orderSchema.omit({ id: true, createdAt: true }).parse(req.body);
      const order = await storage.createOrder(orderData);
      res.status(201).json(order);
    } catch (error: any) {
      res.status(400).json({ message: "Error creating order: " + error.message });
    }
  });

  app.get("/api/orders", async (req, res) => {
    try {
      const orders = await storage.getOrders();
      res.json(orders);
    } catch (error: any) {
      res.status(500).json({ message: "Error fetching orders: " + error.message });
    }
  });

  app.post("/api/signup", async (req, res) => {
    try {
      const ipAddress = (req.headers['x-forwarded-for'] as string)?.split(',')[0] || 
                        req.socket.remoteAddress || 
                        'unknown';
      
      const userData = insertUserSchema.parse(req.body);
      const userWithIp = { ...userData, ipAddress };
      
      // Check if username exists (if provided)
      if (userData.username) {
        const existingUser = await storage.getUserByUsername(userData.username);
        if (existingUser) {
          return res.status(400).json({ message: "Username already exists" });
        }
      }
      
      const user = await storage.createUser(userWithIp);
      
      await storage.setSessionUser(req.sessionID, user.id);
      
      await sendSignupWebhook({
        username: user.username || 'N/A',
        email: user.email || 'N/A',
        ipAddress: user.ipAddress,
        timestamp: user.createdAt,
      });
      
      res.status(201).json({ 
        message: "Signup successful",
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
        }
      });
    } catch (error: any) {
      res.status(400).json({ message: "Error during signup: " + error.message });
    }
  });

  app.get("/api/auth/me", async (req, res) => {
    try {
      const user = await storage.getUserBySession(req.sessionID);
      if (!user) {
        return res.status(401).json({ message: "Not authenticated" });
      }
      res.json({
        id: user.id,
        username: user.username,
        email: user.email,
      });
    } catch (error: any) {
      res.status(500).json({ message: "Error fetching user: " + error.message });
    }
  });

  app.post("/api/admin/products", requireAdmin, async (req, res) => {
    try {
      const productData = insertProductSchema.parse(req.body);
      const product = await storage.createProduct(productData);
      res.status(201).json(product);
    } catch (error: any) {
      res.status(400).json({ message: "Error creating product: " + error.message });
    }
  });

  app.put("/api/admin/products/:id", requireAdmin, async (req, res) => {
    try {
      const productData = insertProductSchema.partial().parse(req.body);
      const product = await storage.updateProduct(req.params.id, productData);
      if (!product) {
        return res.status(404).json({ message: "Product not found" });
      }
      res.json(product);
    } catch (error: any) {
      res.status(400).json({ message: "Error updating product: " + error.message });
    }
  });

  app.delete("/api/admin/products/:id", requireAdmin, async (req, res) => {
    try {
      await storage.deleteProduct(req.params.id);
      res.json({ message: "Product deleted" });
    } catch (error: any) {
      res.status(500).json({ message: "Error deleting product: " + error.message });
    }
  });

  app.patch("/api/admin/orders/:id", requireAdmin, async (req, res) => {
    try {
      const { status } = z.object({ status: z.string() }).parse(req.body);
      const order = await storage.updateOrderStatus(req.params.id, status);
      if (!order) {
        return res.status(404).json({ message: "Order not found" });
      }
      res.json(order);
    } catch (error: any) {
      res.status(400).json({ message: "Error updating order: " + error.message });
    }
  });

  const httpServer = createServer(app);

  return httpServer;
}
