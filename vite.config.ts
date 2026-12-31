import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 상대 경로로 빌드해야 GitHub Pages의 /레포이름/ 아래에서도 동작한다.
export default defineConfig({ base: './', plugins: [react()] });
