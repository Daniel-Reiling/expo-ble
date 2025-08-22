// Reexport the native module. On web, it will be resolved to ExpoBleModule.web.ts
// and on native platforms to ExpoBleModule.ts
export { default } from './ExpoBleModule';
export { default as ExpoBleView } from './ExpoBleView';
export * from  './ExpoBle.types';
