// 只大写显示名称的首字母，保留供应商定义的其余拼写
export const formatEffortName = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1)
