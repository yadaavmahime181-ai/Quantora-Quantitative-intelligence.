/** Business types supported by the feasibility engine (key, label). */
export const BUSINESS_TYPES = [
  ["food_retail", "Specialty food retail (dates, dry fruits, spices…)"], ["restaurant", "Restaurant"], ["cafe", "Café / coffee shop"],
  ["bakery", "Bakery / sweets"], ["grocery", "Grocery / supermarket"], ["clothing", "Clothing / fashion"], ["electronics", "Electronics / mobile"],
  ["pharmacy", "Pharmacy"], ["salon", "Salon / beauty"], ["gym", "Gym / fitness"], ["ecommerce", "E-commerce / D2C brand"], ["saas", "Software / SaaS"],
  ["services", "Professional services"], ["education", "Coaching / education"], ["manufacturing", "Small-scale manufacturing"], ["other", "Other"],
];

export const typeLabel = (k) => (BUSINESS_TYPES.find(([key]) => key === k) || [k, k])[1];
