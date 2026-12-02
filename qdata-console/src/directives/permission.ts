import type { Directive, DirectiveBinding } from 'vue'
import { useAuthStore } from '@/stores/auth'

/**
 * v-permi="'system:user:add'"  or  v-permi="['a:b:c', 'd:e:f']"
 * Removes the element entirely when the permission code is missing, so the UI
 * can never offer an action the backend will reject with 403.
 */
export const permissionDirective: Directive<HTMLElement, string | string[]> = {
  mounted(el: HTMLElement, binding: DirectiveBinding<string | string[]>) {
    const auth = useAuthStore()
    const value = binding.value
    if (!value) return
    if (!auth.hasPermi(value)) {
      el.parentNode?.removeChild(el)
    }
  },
}
