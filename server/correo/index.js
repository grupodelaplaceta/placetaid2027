import { supabase } from '../supabase.js'
import { crearCola } from './cola.js'

export const cola = crearCola(supabase)
