// Static frontend mode is explicit at image build time. Any missing or unknown value
// remains in evaluation mode so a customer-facing build cannot be assumed accidentally.
export const isEvaluationBuild = import.meta.env.VITE_DOCTORSALE_DEPLOYMENT_MODE !== 'customer';
