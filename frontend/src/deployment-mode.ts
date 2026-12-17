// Evaluation is opt-in for production builds. A local Vite dev server remains evaluation
// by default so developers can exercise synthetic flows without configuring a bundle mode.
const deploymentMode = import.meta.env.VITE_DOCTORSALE_DEPLOYMENT_MODE;
export const isEvaluationBuild = deploymentMode === 'evaluation'
  || (import.meta.env.DEV && deploymentMode !== 'customer');
