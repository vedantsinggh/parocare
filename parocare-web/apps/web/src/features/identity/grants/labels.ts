function words(value: string): string {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
}

function sentence(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function moduleLabel(module: string): string {
  return module === 'selfService' ? 'Caregiver, own records only' : sentence(words(module));
}

/** "caregivers.timeOff.approve" reads as "Time off: approve". */
export function permissionLabel(permission: string): string {
  const [, subject = '', action = ''] = permission.split('.');
  return `${sentence(words(subject))}: ${words(action)}`;
}
