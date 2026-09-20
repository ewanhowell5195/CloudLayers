#version 330
#extension GL_ARB_separate_shader_objects : require

#include <minecraft:dynamictransforms.glsl>
#include <minecraft:cloud_trace.glsl>

uniform sampler2D Sampler0;

layout(location = 0) in vec2 texCoord0;
layout(location = 1) in vec3 viewPos;

layout(location = 0) out vec4 fragColor;

const float SUN_SCALE = 30.0;
const float MOON_SCALE = 20.0;
const vec3 DAY_SKY = vec3(120.0, 167.0, 255.0) / 255.0;

mat3 world_frame() {
    vec3 worldZ = normalize(ModelViewMat[0].xyz);
    vec3 body = normalize(ModelViewMat[1].xyz);
    vec3 side = cross(worldZ, body);
    float a = atan(body.x, side.x);
    vec3 up = cos(a) * body - sin(a) * side;
    if (up.y < -1e-5 || (up.y < 1e-5 && up.z > 0.0)) up = -up;
    return mat3(cross(up, worldZ), up, worldZ);
}

void main() {
    vec4 color = texture(Sampler0, texCoord0);
    if (color.a == 0.0) {
        discard;
    }
    vec3 lit = color.rgb * ColorModulator.rgb;
    float alpha = color.a * ColorModulator.a;

    float scale = length(ModelViewMat[0].xyz);
    bool isSun = abs(scale - SUN_SCALE) < 0.5;
    if (!isSun && abs(scale - MOON_SCALE) > 0.5) {
        fragColor = vec4(lit, alpha);
        return;
    }

    mat3 frame = world_frame();
    vec3 rd = normalize(viewPos) * frame;
    float bodyElevation = dot(normalize(ModelViewMat[1].xyz), frame[1]);
    float day = clamp(((isSun ? bodyElevation : -bodyElevation) + 0.25) / 0.5, 0.0, 1.0);
    vec3 visible = min(lit, 1.0 - DAY_SKY * day);
    fragColor = vec4(visible * cloud_transmittance(rd), alpha);
}
