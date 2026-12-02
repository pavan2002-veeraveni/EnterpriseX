import express from 'express';
import { createApp } from './app';

const app = createApp() as express.Express;

export default app;
