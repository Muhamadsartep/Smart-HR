module.exports = {
  apps: [
    {
      name: 'gmc-backend',
      cwd: './server',
      script: 'start_backend.js',
      watch: false,
      env: {
        NODE_ENV: 'production'
      }
    },
    {
      name: 'gmc-frontend',
      cwd: './',
      script: 'npm',
      args: 'run preview',
      watch: false,
      env: {
        NODE_ENV: 'production'
      }
    }
  ]
};
