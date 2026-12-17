import { forwardRef } from 'react'
import type { LucideIcon, LucideProps } from 'lucide-react'

/**
 * The Grasshopper mark: the insect alone, filling the 24 px grid of the lucide icons. It stands for the
 * Grasshopper interface in the sidebar and on the home page. Traced from the maintainer's 900 px image; the same
 * path is in `design-system/icons/grasshopper.svg`. The legs are drawn a little thicker than in the image (by 6 of its
 * 900 px), so they still show at 16 px. It takes the props of a lucide icon, so it fits where a
 * `LucideIcon` is expected; it is filled with `currentColor`, so the stroke props have no effect.
 */
const PATH =
  'M17.56 1.19Q17.42 1.04 17.33 1.02Q17.24 1 17.14 1.07Q17.03 1.14 17.12 3.34Q17.21 5.53 17.17 5.55Q17.14 5.57 16.75 5.38Q16.36 5.18 16.29 5.2Q16.22 5.22 16.13 5.36Q16.04 5.5 15.79 5.48Q15.54 5.46 15.49 5.52Q15.44 5.57 15.44 5.69Q15.44 5.82 15.56 6.17Q15.68 6.53 15.67 6.62Q15.65 6.7 15.12 7.18Q14.59 7.66 13.51 7.62Q12.43 7.59 12.09 7.78Q11.75 7.98 11.56 8.26Q11.36 8.55 10.92 8.44Q10.48 8.33 10.39 8.35Q10.3 8.37 10.23 8.44Q10.16 8.51 10.14 8.67Q10.12 8.83 10.32 8.95Q10.51 9.08 10.53 9.13Q10.55 9.18 9.31 9.18Q8.07 9.18 7.77 9.25Q7.47 9.33 6.03 10.42Q4.6 11.52 4.29 11.63Q3.99 11.73 3.6 11.73Q3.21 11.73 2.91 11.89Q2.61 12.05 2.61 12.12Q2.61 12.19 2.7 12.28Q2.79 12.37 3.02 12.5Q3.25 12.62 3.75 12.6Q4.24 12.58 4.74 12.39Q5.23 12.19 6.1 11.49Q6.97 10.78 7.39 10.57Q7.82 10.35 8.09 10.3Q8.35 10.25 10.25 10.19L12.14 10.14L11.36 11.31Q10.58 12.48 10.51 12.64Q10.44 12.8 10.44 13.06Q10.44 13.33 10.49 13.47Q10.55 13.61 10.72 13.72Q10.9 13.82 11.27 13.81Q11.65 13.79 11.86 13.7Q12.07 13.61 12.3 13.45Q12.53 13.29 12.57 13.31L12.6 13.33L11.81 13.97Q11.01 14.6 10.53 15.19Q10.05 15.77 9.01 17.83Q7.96 19.88 7.55 20.52Q7.15 21.16 6.72 21.69Q6.3 22.22 6.33 22.42Q6.37 22.61 6.47 22.77Q6.58 22.93 6.69 22.93Q6.79 22.93 7 22.75Q7.22 22.57 7.25 22.45Q7.29 22.33 7.55 22.08Q7.82 21.83 8.09 21.48Q8.35 21.12 9.22 19.58Q10.09 18.04 10.41 17.3Q10.72 16.55 10.92 16.25Q11.11 15.95 11.66 15.37Q12.21 14.78 12.67 14.5Q13.13 14.21 13.86 13.63Q14.59 13.05 15.12 12.5Q15.65 11.95 15.97 11.42L16.29 10.88L16.32 11.5Q16.36 12.12 16.5 12.5Q16.64 12.87 17.83 14.14Q19.01 15.42 19.26 15.44Q19.51 15.45 19.62 15.38Q19.72 15.31 19.69 15.14Q19.65 14.96 18.68 13.82Q17.7 12.69 17.58 12.5Q17.46 12.3 17.35 10.76Q17.24 9.22 17.33 9.08Q17.42 8.94 17.51 8.92Q17.6 8.9 18.04 8.97Q18.48 9.04 18.94 9.18Q19.4 9.33 19.62 9.33Q19.83 9.33 19.95 9.27Q20.08 9.22 20.22 9.08Q20.36 8.94 20.52 8.88Q20.68 8.83 20.91 8.62Q21.14 8.4 21.14 8.33Q21.14 8.26 21.09 8.21Q21.03 8.16 20.79 8.09Q20.54 8.01 20.2 8.1Q19.86 8.19 19.56 8.21Q19.26 8.23 18.86 8.16Q18.45 8.09 18.24 7.98Q18.02 7.87 18.29 7.52Q18.55 7.16 18.54 6.7Q18.52 6.24 18.61 6.03Q18.7 5.82 18.89 5.66Q19.09 5.5 19.99 5.02Q20.89 4.54 21.12 4.31Q21.35 4.08 21.35 3.99Q21.35 3.9 21.25 3.78Q21.14 3.66 20.95 3.67Q20.75 3.69 20.1 3.99Q19.44 4.29 18.8 4.72L18.16 5.14L17.99 3.41Q17.81 1.67 17.76 1.51Q17.7 1.35 17.56 1.19Z'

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
      <path d={PATH} />
    </svg>
  )
}) as LucideIcon

export default GrasshopperIcon
