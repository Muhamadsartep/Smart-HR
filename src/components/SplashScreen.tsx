import React from 'react';
import { motion } from 'motion/react';

export default function SplashScreen() {
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-white dark:bg-gray-800"
      style={{ animation: 'fadeIn 0.6s ease-out forwards' }}
    >
      <motion.img 
        src="/splash-logo.png" 
        alt="Splash Logo"
        className="w-4/5 max-w-sm"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
      />
    </motion.div>
  );
}
