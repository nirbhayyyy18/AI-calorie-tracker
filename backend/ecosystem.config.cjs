module.exports = {
  apps: [
    {
      name: 'ai-calorie-tracker-api',
      script: './dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '380M',
      env: {
        NODE_ENV: 'production',
        PORT: 4000,
      },
    },
  ],
};
