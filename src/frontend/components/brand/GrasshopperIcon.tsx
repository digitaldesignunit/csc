import { forwardRef } from 'react'
import type { LucideIcon, LucideProps } from 'lucide-react'

/**
 * The Grasshopper mark: a disc with the insect cut out, on the 24 px grid of the lucide icons. It stands for the
 * Grasshopper interface in the sidebar and on the home page. Traced from the maintainer's 900 px image; the same
 * path is in `design-system/icons/grasshopper.svg`. It takes the props of a lucide icon, so it fits where a
 * `LucideIcon` is expected; it is filled with `currentColor`, so the stroke props have no effect.
 */
const PATH =
  'M12 1a11 11 0 1 0 0 22a11 11 0 1 0 0-22ZM15.84 4.01Q15.88 4 15.95 4.09Q16.03 4.18 16.07 4.3Q16.11 4.42 16.24 5.83L16.37 7.23L16.8 6.92Q17.22 6.6 17.61 6.39Q18 6.18 18.29 6.06Q18.58 5.94 18.66 6.01Q18.74 6.08 18.59 6.23Q18.45 6.39 17.78 6.75Q17.11 7.1 16.94 7.24Q16.77 7.39 16.7 7.55Q16.64 7.7 16.65 8.05Q16.66 8.39 16.44 8.68Q16.22 8.97 16.34 9.07Q16.45 9.18 16.77 9.25Q17.08 9.33 17.32 9.35Q17.56 9.36 17.86 9.28Q18.16 9.2 18.37 9.25L18.58 9.31L18.44 9.44Q18.29 9.57 18.16 9.61Q18.03 9.65 17.89 9.78Q17.74 9.91 17.58 9.91Q17.43 9.91 17.08 9.81Q16.74 9.7 16.41 9.65Q16.09 9.6 15.94 9.65Q15.8 9.7 15.74 9.81Q15.69 9.91 15.77 11.11Q15.85 12.3 15.94 12.45Q16.03 12.59 16.7 13.35Q17.37 14.12 17.45 14.27L17.53 14.43L17.37 14.44Q17.22 14.46 16.34 13.5Q15.46 12.54 15.36 12.21Q15.27 11.88 15.27 11.34L15.27 10.8L15.15 10.91Q15.03 11.01 14.92 11.26Q14.8 11.51 14.6 11.79Q14.4 12.07 13.92 12.53Q13.43 12.99 13.06 13.27Q12.7 13.56 12.35 13.77Q12.01 13.98 11.53 14.51Q11.04 15.03 10.71 15.74Q10.38 16.45 9.74 17.6Q9.1 18.74 8.9 19Q8.7 19.26 8.51 19.45Q8.31 19.63 8.28 19.72Q8.26 19.82 8.12 19.92Q7.99 20.03 7.91 19.84Q7.84 19.66 8.15 19.26Q8.47 18.87 8.77 18.4Q9.07 17.92 9.73 16.61Q10.38 15.3 10.58 14.97Q10.78 14.64 11.03 14.35Q11.28 14.06 11.91 13.56Q12.54 13.06 13.18 12.45L13.83 11.83L12.79 12.51Q11.75 13.2 11.66 13.22Q11.57 13.25 11.34 13.25Q11.12 13.25 11.07 13.22Q11.01 13.2 10.96 13.08Q10.91 12.96 10.92 12.78Q10.94 12.59 11.12 12.28Q11.3 11.96 11.8 11.24Q12.3 10.52 12.3 10.49Q12.3 10.46 10.67 10.54Q9.04 10.62 8.86 10.67Q8.68 10.73 8.4 10.87Q8.12 11.01 7.56 11.49Q6.99 11.96 6.69 12.12Q6.39 12.28 6.22 12.32Q6.05 12.35 5.75 12.35Q5.44 12.35 5.27 12.24L5.1 12.12L5.26 12.04Q5.42 11.96 5.71 11.96Q6 11.96 6.26 11.87Q6.52 11.78 7.59 10.96Q8.65 10.15 8.83 10.11Q9.02 10.07 10.16 10.07Q11.3 10.07 11.29 10.02Q11.28 9.96 10.98 9.79Q10.67 9.62 10.71 9.53Q10.75 9.44 11.15 9.52Q11.54 9.6 11.66 9.4Q11.78 9.2 12.01 9.04Q12.25 8.89 12.6 8.89Q12.96 8.89 13.25 8.93Q13.54 8.97 13.73 8.94Q13.93 8.91 14.35 8.53Q14.77 8.15 14.79 8.03Q14.8 7.91 14.71 7.65Q14.61 7.39 14.63 7.34Q14.64 7.28 14.84 7.31Q15.03 7.34 15.06 7.24Q15.09 7.15 15.13 7.13Q15.17 7.1 15.47 7.26Q15.77 7.42 15.86 7.38Q15.95 7.34 15.88 5.68Q15.8 4.03 15.84 4.01Z'

const GrasshopperIcon = forwardRef<SVGSVGElement, LucideProps>(function GrasshopperIcon(
  // The stroke props are taken out so they do not reach the svg element.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  { size = 24, color = 'currentColor', strokeWidth, absoluteStrokeWidth, className, ...rest },
  ref,
) {
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={color}
      className={['lucide', className].filter(Boolean).join(' ')}
      {...rest}
    >
      <path fillRule="evenodd" d={PATH} />
    </svg>
  )
}) as LucideIcon

export default GrasshopperIcon
